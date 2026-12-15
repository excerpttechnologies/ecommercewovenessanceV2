/**
 * Reconcile website inventoryCommitments against active Reserved orders.
 *
 *   npx tsx scripts/reconcile-commitments.ts            # dry run (default): print stuck holds
 *   npx tsx scripts/reconcile-commitments.ts --apply     # reset stuck holds to match live Reserved orders
 *
 * Reads website `orders` whose `inventory.status === "Reserved"` and `orderStatus` is neither
 * Cancelled nor Returned, sums each allocation's qty by `barcodeLabelId`, and resets any
 * `inventoryCommitments` counter whose stored `committed` does not match.
 * Never edits RetailERP collections.
 */
import "dotenv/config";
import mongoose from "mongoose";

const APPLY = process.argv.includes("--apply");
const round = (value: number) => Math.round(value * 1000) / 1000;

async function main() {
  const webUri = process.env.MONGODB_URI ?? process.env.MONGO_URI;
  const dbName = process.env.WEB_DB_NAME ?? "woven_essence_web";
  if (!webUri) {
    console.error("No MONGODB_URI / MONGO_URI in the environment.");
    process.exit(1);
  }

  console.log(`mode: ${APPLY ? "APPLY" : "DRY RUN"} (use --apply to update inventoryCommitments)`);
  const conn = await mongoose
    .createConnection(webUri, { dbName, serverSelectionTimeoutMS: 8000 })
    .asPromise();

  try {
    const db = conn.db!;
    const ordersCol = db.collection("orders");
    const commitmentsCol = db.collection("inventoryCommitments");

    const reservedOrders = await ordersCol
      .find(
        {
          "inventory.status": "Reserved",
          orderStatus: { $nin: ["Cancelled", "Returned"] },
        },
        { projection: { orderNo: 1, "inventory.lines": 1 } },
      )
      .toArray();

    const expectedByLabel = new Map<string, number>();
    for (const order of reservedOrders) {
      const lines = Array.isArray(order.inventory?.lines) ? order.inventory.lines : [];
      for (const line of lines) {
        const allocations = Array.isArray(line?.allocations) ? line.allocations : [];
        for (const allocation of allocations) {
          const id = String(allocation?.barcodeLabelId ?? "");
          const qty = Number(allocation?.qty ?? 0);
          if (!id || !Number.isFinite(qty) || qty <= 0) continue;
          expectedByLabel.set(id, round((expectedByLabel.get(id) ?? 0) + qty));
        }
      }
    }

    const existing = await commitmentsCol.find({}).toArray();
    let driftCount = 0;

    for (const doc of existing) {
      const id = String(doc._id);
      const current = round(Number(doc.committed) || 0);
      const expected = expectedByLabel.get(id) ?? 0;
      if (Math.abs(current - expected) <= 0.0005) continue;

      driftCount++;
      const label = `${doc.barcode ?? id} (${id})`;
      console.log(`  DRIFT    ${label}: committed=${current} -> expected=${expected}`);

      if (APPLY) {
        await commitmentsCol.updateOne(
          { _id: doc._id },
          { $set: { committed: expected, updatedAt: new Date() } },
        );
      }
    }

    if (!driftCount) {
      console.log("All inventoryCommitments already match active Reserved orders.");
    } else if (APPLY) {
      console.log(`Updated ${driftCount} commitment record(s).`);
    } else {
      console.log(`Found ${driftCount} drifted commitment record(s). Re-run with --apply to fix.`);
    }
  } finally {
    await conn.close();
  }
}

main().catch((error) => {
  console.error("Commitment reconciliation failed:", String((error as Error)?.message ?? error));
  process.exit(1);
});
