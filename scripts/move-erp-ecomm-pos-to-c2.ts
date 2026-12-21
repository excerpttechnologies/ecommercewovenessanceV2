/**
 * Move existing synced Website POS invoices (`WE/26/01000+`, `staffNote: "ONLINE_E_COM"`)
 * in RetailERP from `TEMPLE FABRIC JNR` (`6a858d389d37d436b1fc02b0`) to `TEMPLE FABRICS C2`
 * (`6a8548c740f8ec449f69ce63`) with `counterId: null` (unless C2 has an active `poscounter`).
 *
 *   npx tsx scripts/move-erp-ecomm-pos-to-c2.ts           # dry run (default, zero DB writes)
 *   npx tsx scripts/move-erp-ecomm-pos-to-c2.ts --apply   # apply updates in grooretailerp1.posinvoice
 *
 * Safety:
 *  - Filters strictly for BOTH `invoiceNo` matching `^WE/\d{2}/` AND `staffNote: "ONLINE_E_COM"`,
 *    so offline store bills (`TFJ/26/...`) are never matched or modified.
 *  - Never touches stock (`barcodeLabel`), bill numbers, amounts, payments, or customers.
 */
import "dotenv/config";
import { closeConnections, getErpWriteConnection, toObjectIdOrString } from "@/lib/db";
import type { AnyDoc } from "@/models/_util";

const APPLY = process.argv.includes("--apply");
const TARGET_BUSINESS_ID = (process.env.ERP_POS_BUSINESS_ID || "6a853cdefb266c4358beb548").trim();
const TARGET_LOCATION_ID = (process.env.ERP_POS_LOCATION_ID || "6a8548c740f8ec449f69ce63").trim();
const TARGET_COUNTER_ID = (process.env.ERP_POS_COUNTER_ID || "").trim();

async function main() {
  console.log(
    `mode: ${APPLY ? "APPLY (moving WE/26/* online POS bills to TEMPLE FABRICS C2)" : "DRY RUN (read-only; use --apply to write)"}`,
  );

  const erpConn = await getErpWriteConnection();
  const erpDb = erpConn.db;
  if (!erpDb) throw new Error("ERP database connection unavailable");

  const locationsCol = erpDb.collection("companylocation");
  const countersCol = erpDb.collection("poscounter");
  const posCol = erpDb.collection("posinvoice");

  const targetLocationOid = toObjectIdOrString(TARGET_LOCATION_ID);
  const targetLocation = await locationsCol.findOne({ _id: targetLocationOid as never });
  if (!targetLocation) {
    throw new Error(`Target companylocation ${TARGET_LOCATION_ID} not found in ${erpDb.databaseName}`);
  }

  let targetCounterOid: unknown = null;
  if (TARGET_COUNTER_ID) {
    targetCounterOid = toObjectIdOrString(TARGET_COUNTER_ID);
  } else {
    const activeCounter = await countersCol.findOne({
      locationId: targetLocationOid,
      businessId: toObjectIdOrString(TARGET_BUSINESS_ID),
      status: { $ne: "Inactive" },
    });
    if (activeCounter?._id) targetCounterOid = activeCounter._id;
  }

  console.log(
    `Target location: "${String(targetLocation.name || "")}" (${TARGET_LOCATION_ID}), target counterId: ${targetCounterOid ? String(targetCounterOid) : "null (no counter)"}`,
  );

  const ecommBills = await posCol
    .find({
      invoiceNo: { $regex: "^WE/\\d{2}/" },
      staffNote: "ONLINE_E_COM",
    })
    .sort({ invoiceNo: 1, _id: 1 })
    .toArray();

  console.log(`Found ${ecommBills.length} Website E-COM POS invoice(s) in ${erpDb.databaseName}.posinvoice.`);

  let moved = 0;
  let skipped = 0;

  for (const bill of ecommBills as AnyDoc[]) {
    const invoiceNo = String(bill.invoiceNo || "");
    const curLoc = bill.locationId ? String(bill.locationId) : "";
    const curCounter = bill.counterId ? String(bill.counterId) : null;
    const desiredCounter = targetCounterOid ? String(targetCounterOid) : null;

    if (curLoc === TARGET_LOCATION_ID && curCounter === desiredCounter) {
      skipped += 1;
      console.log(`  SKIP  ${invoiceNo} -> already on ${TARGET_LOCATION_ID} (counter=${desiredCounter ?? "null"})`);
      continue;
    }

    const buyer = String(bill.customerSnapshot?.firstName || bill.customerContact || "Online Customer").trim();
    const amt = Number(bill.totalAmount ?? 0).toFixed(2);

    if (!APPLY) {
      moved += 1;
      console.log(
        `  MOVE  ${invoiceNo} (${buyer}, ₹${amt}) from location=${curLoc || "none"} counter=${curCounter ?? "null"} -> location=${TARGET_LOCATION_ID} counter=${desiredCounter ?? "null"}`,
      );
      continue;
    }

    await posCol.updateOne(
      { _id: bill._id },
      {
        $set: {
          locationId: targetLocationOid,
          counterId: targetCounterOid ?? null,
          updatedAt: new Date(),
        },
      },
    );
    moved += 1;
    console.log(`  MOVED ${invoiceNo} (${buyer}, ₹${amt}) -> ${TARGET_LOCATION_ID} (counter=${desiredCounter ?? "null"})`);
  }

  console.log(`\nSummary (${APPLY ? "APPLIED" : "DRY RUN"}): moved=${moved}, skipped=${skipped}, total=${ecommBills.length}`);
  await closeConnections();
}

main().catch(async (err) => {
  console.error(err);
  await closeConnections().catch(() => {});
  process.exit(1);
});
