import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession, hasPermission } from "@/lib/auth";
import { getInvoice } from "@/lib/invoice/build";
import { TaxInvoiceDocument } from "@/components/admin/invoice/tax-invoice-document";
import { InvoiceActions } from "@/components/admin/invoice/invoice-actions";
import { A4_PRINT_CSS } from "@/components/admin/invoice/print-styles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tax Invoice", robots: { index: false, follow: false } };

export default async function TaxInvoicePage({ params }: { params: Promise<{ orderNo: string }> }) {
  const session = await getAdminSession();
  const { orderNo } = await params;
  const decoded = decodeURIComponent(orderNo);
  if (!session) redirect(`/admin/login?next=${encodeURIComponent(`/admin/invoice/${orderNo}`)}`);
  if (!hasPermission(session, "orders:read")) redirect("/admin");

  const invoice = await getInvoice(decoded);
  if (!invoice) {
    return (
      <main className="mx-auto max-w-md px-6 py-16 text-center">
        <style>{A4_PRINT_CSS}</style>
        <h1 className="text-lg font-semibold text-ink">No tax invoice yet</h1>
        <p className="mt-2 text-sm text-muted">
          Use “Generate Tax Invoice” on the order page. An issued tax invoice keeps its number.
        </p>
        <Link
          href={`/admin/orders/${encodeURIComponent(decoded)}`}
          className="mt-6 inline-block rounded-sm bg-olive px-4 py-2 text-xs font-semibold uppercase tracking-widest text-white"
        >
          Back to Order
        </Link>
      </main>
    );
  }

  return (
    <div className="invoice-print-root min-h-screen bg-[#ececec]">
      <style>{A4_PRINT_CSS}</style>
      <InvoiceActions orderNo={invoice.orderNo} invoiceNo={invoice.invoiceNo} kind="tax" />
      <main className="overflow-x-auto px-3 py-6 print:p-0">
        <TaxInvoiceDocument snapshot={invoice.snapshot} />
      </main>
    </div>
  );
}
