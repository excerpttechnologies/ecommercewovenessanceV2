/**
 * Backfill existing Paid website orders into ERP Sell -> POS (`Ecomm Invoice`, `WE/26/01000+`)
 * and sync `erpInvoiceNo` + Website Tax Invoice numbers oldest-buyer-first (FIFO).
 *
 *   npx tsx scripts/backfill-erp-ecomm-invoices.ts            # dry run (default, zero DB writes)
 *   npx tsx scripts/backfill-erp-ecomm-invoices.ts --apply    # assign WE/26/01000+ in FIFO order & create ERP POS bills
 *
 * Stock safety: does NOT touch `barcodeLabel` stock (`syncPaidOrderToErpPos` never deducts stock).
 * Idempotent: skips orders that already have `erpInvoiceNo` or an existing ERP `posinvoice`.
 */
import "dotenv/config";
import { closeConnections, getErpWriteConnection, getWebConnection } from "@/lib/db";
import {
  formatDocNumber,
  previewInvoiceNumberPlan,
  syncPaidOrderToErpPos,
} from "@/lib/erp/pos-invoice";
import { OrderModel } from "@/models/erp/order.model";
import { InvoiceModel } from "@/models/web/invoice.model";
import type { AnyDoc } from "@/models/_util";

const APPLY = process.argv.includes("--apply");

async function main() {
  console.log(
    `mode: ${APPLY ? "APPLY (creating ERP Ecomm POS bills & saving WE/26/01000+ numbers)" : "DRY RUN (read-only; use --apply to write)"}`,
  );

  const webConn = await getWebConnection();
  const erpConn = await getErpWriteConnection();
  const erpDb = erpConn.db;
  if (!erpDb) throw new Error("ERP database connection unavailable");

  const Orders = OrderModel(webConn);
  const Invoices = InvoiceModel(webConn);

  const paidOrders = await Orders.find({ paymentStatus: "Paid" })
    .sort({ createdAt: 1, _id: 1 })
    .select("orderNo erpInvoiceNo shippingAddress createdAt paidAt netAmount")
    .lean<AnyDoc[]>();

  console.log(
    `Found ${paidOrders.length} Paid order(s) in ${webConn.db?.databaseName ?? "web DB"} (oldest buyer first).`,
  );

  const plan = await previewInvoiceNumberPlan(erpDb);
  console.log(
    `ERP Doc Setup matched: type="${plan.docType}" prefix="${plan.prefix}" next="${formatDocNumber(plan.prefix, plan.floor + 1, plan.pad, plan.suffix)}"`,
  );

  let synced = 0;
  let skipped = 0;
  let updatedTaxInvoices = 0;
  let failed = 0;
  let previewSeq = plan.floor;

  for (const order of paidOrders) {
    const orderNo = String(order.orderNo);
    const buyer = String(order.shippingAddress?.name ?? "").trim() || "Online Customer";
    const dt = order.paidAt || order.createdAt ? new Date(order.paidAt || order.createdAt).toISOString().slice(0, 10) : "";

    if (!APPLY) {
      if (order.erpInvoiceNo) {
        skipped += 1;
        console.log(`  SKIP    ${orderNo} (${dt}) ${buyer} -> already ${order.erpInvoiceNo}`);
      } else {
        previewSeq += 1;
        synced += 1;
        const nextNo = formatDocNumber(plan.prefix, previewSeq, plan.pad, plan.suffix);
        console.log(`  ASSIGN  ${orderNo} (${dt}) ${buyer} -> ${nextNo}`);
      }
      continue;
    }

    try {
      const res = await syncPaidOrderToErpPos(orderNo);
      if (res.synced && res.erpInvoiceNo) {
        synced += 1;
        console.log(`  SYNCED  ${orderNo} (${dt}) ${buyer} -> ${res.erpInvoiceNo} (posinvoice=${res.erpInvoiceId})`);
      } else if (res.alreadySynced) {
        skipped += 1;
        console.log(`  SKIP    ${orderNo} (${dt}) ${buyer} -> already ${res.erpInvoiceNo}`);
      } else {
        skipped += 1;
        console.log(`  SKIP    ${orderNo} (${dt}) ${buyer} -> ${res.reason ?? "skipped"}`);
      }

      const billNo = res.erpInvoiceNo || (order.erpInvoiceNo ? String(order.erpInvoiceNo) : "");
      if (billNo) {
        const existingInv = await Invoices.findOne({ orderNo }).select("invoiceNo").lean<AnyDoc>();
        if (existingInv && existingInv.invoiceNo !== billNo) {
          await Invoices.updateOne(
            { orderNo },
            { $set: { invoiceNo: billNo, "snapshot.invoiceNo": billNo } },
          );
          updatedTaxInvoices += 1;
          console.log(`          updated existing Tax Invoice ${existingInv.invoiceNo} -> ${billNo}`);
        }
      }
    } catch (err) {
      failed += 1;
      console.error(`  FAIL    ${orderNo} (${dt}) ${buyer}:`, err instanceof Error ? err.message : err);
    }
  }

  console.log(
    `\nSummary (${APPLY ? "APPLIED" : "DRY RUN"}): synced=${synced}, skipped=${skipped}, updatedTaxInvoices=${updatedTaxInvoices}, failed=${failed}`,
  );
  await closeConnections();
  if (failed > 0) process.exit(1);
}

main().catch(async (err) => {
  console.error(err);
  await closeConnections().catch(() => {});
  process.exit(1);
});
