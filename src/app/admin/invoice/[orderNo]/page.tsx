import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession, hasPermission } from "@/lib/auth";
import { getInvoice } from "@/lib/invoice/build";
import { InvoiceDocument } from "@/components/admin/invoice/invoice-document";
import { InvoiceActions } from "@/components/admin/invoice/invoice-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };

const PRINT_CSS = `
  @page { size: 80mm auto; margin: 0; }
  html, body { background: #f3f0f1; }
  .invoice-sheet { box-shadow: 0 1px 12px rgba(0,0,0,0.12); }
  @media print {
    html, body { background: #fff !important; }
    .no-print { display: none !important; }
    /* A viewport-height wrapper would add a blank second page on thermal paper. */
    .invoice-print-root { min-height: 0 !important; }
    .invoice-sheet { box-shadow: none !important; margin: 0 !important; width: 100% !important; padding: 3mm !important; }
    .invoice-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`;

export default async function InvoicePreviewPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const session = await getAdminSession();
  const { orderNo } = await params;
  const decoded = decodeURIComponent(orderNo);
  if (!session) redirect(`/admin/login?next=${encodeURIComponent(`/admin/invoice/${orderNo}`)}`);
  if (!hasPermission(session, "orders:read")) redirect("/admin");

  const invoice = await getInvoice(decoded);
  if (!invoice) {
    return (
      <main className="mx-auto max-w-md px-6 py-16 text-center">
        <style>{PRINT_CSS}</style>
        <h1 className="text-lg font-semibold text-ink">No invoice yet</h1>
        <p className="mt-2 text-sm text-muted">Generate the invoice from the order page first. An issued invoice keeps its number.</p>
        <Link href={`/admin/orders/${encodeURIComponent(decoded)}`} className="mt-6 inline-block rounded-sm bg-olive px-4 py-2 text-xs font-semibold uppercase tracking-widest text-white">
          Back to Order
        </Link>
      </main>
    );
  }

  return (
    <div className="invoice-print-root min-h-screen bg-[#f3f0f1]">
      <style>{PRINT_CSS}</style>
      <InvoiceActions orderNo={invoice.orderNo} invoiceNo={invoice.invoiceNo} />
      <main className="px-2 py-6 print:p-0">
        <InvoiceDocument snapshot={invoice.snapshot} />
      </main>
    </div>
  );
}
