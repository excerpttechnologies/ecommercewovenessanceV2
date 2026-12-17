/**
 * Backfill existing Paid website customers into ERP Contacts -> Customers (`E-COM`).
 *
 *   npx tsx scripts/sync-erp-ecom-customers.ts            # dry run (default, zero DB writes)
 *   npx tsx scripts/sync-erp-ecom-customers.ts --apply    # create/link E-COM customers in ERP
 *
 * Safe for historical orders: creates/matches ONLY `E-COM` customer records in ERP `contact`
 * (or `customer` if split) and stores `erpCustomerId` on `orders`. Never touches `posinvoice`,
 * `counter`, or `barcodeLabel` stock.
 */
import "dotenv/config";
import { closeConnections, getWebConnection } from "@/lib/db";
import { normalizeMobile10, syncPaidOrderCustomerToErp } from "@/lib/erp/pos-invoice";
import { OrderModel } from "@/models/erp/order.model";
import type { AnyDoc } from "@/models/_util";

const APPLY = process.argv.includes("--apply");

async function main() {
  console.log(
    `mode: ${APPLY ? "APPLY (writing E-COM customers to ERP)" : "DRY RUN (read-only; use --apply to write)"}`,
  );

  const webConn = await getWebConnection();
  const Orders = OrderModel(webConn);

  const paidOrders = await Orders.find({ paymentStatus: "Paid" })
    .sort({ createdAt: 1, _id: 1 })
    .select("orderNo shippingAddress erpCustomerId createdAt")
    .lean<AnyDoc[]>();

  console.log(`Found ${paidOrders.length} Paid website order(s) in ${webConn.db?.databaseName ?? "web DB"}.`);

  let created = 0;
  let matched = 0;
  let skipped = 0;
  const seenPhones = new Set<string>();

  for (const order of paidOrders) {
    const orderNo = String(order.orderNo);
    const normPhone = normalizeMobile10(order.shippingAddress?.phone);

    if (!APPLY && normPhone && seenPhones.has(normPhone)) {
      matched += 1;
      console.log(`  MATCH   ${orderNo}: ${order.shippingAddress?.name ?? ""} (${normPhone}) [same buyer in batch]`);
      continue;
    }

    const res = await syncPaidOrderCustomerToErp(orderNo, { apply: APPLY });
    if (res.action === "created") {
      created += 1;
      if (normPhone) seenPhones.add(normPhone);
      console.log(
        `  CREATE  ${orderNo}: ${res.name ?? ""} (${res.phone ?? ""})${res.contactId ? ` -> ${res.contactId}` : ""}`,
      );
    } else if (res.action === "matched") {
      matched += 1;
      if (normPhone) seenPhones.add(normPhone);
      console.log(
        `  MATCH   ${orderNo}: ${res.name ?? ""} (${res.phone ?? ""}) -> existing ${res.contactId || res.erpCustomerId}`,
      );
    } else {
      skipped += 1;
      console.log(`  SKIP    ${orderNo}: ${res.reason ?? "skipped"}`);
    }
  }

  console.log(
    `\nSummary (${APPLY ? "APPLIED" : "DRY RUN"}): created=${created}, matched=${matched}, skipped=${skipped}`,
  );
  await closeConnections();
}

main().catch(async (err) => {
  console.error(err);
  await closeConnections().catch(() => {});
  process.exit(1);
});
