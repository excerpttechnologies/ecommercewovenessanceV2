import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminSession, hasPermission } from "@/lib/auth";
import { buildShippingInvoice, getInvoice } from "@/lib/invoice/build";
import { TaxInvoiceDocument } from "@/components/admin/invoice/tax-invoice-document";
import { ShippingInvoiceDocument } from "@/components/admin/invoice/shipping-invoice-document";
import { InvoiceActions } from "@/components/admin/invoice/invoice-actions";
import { AutoPrint } from "@/components/admin/invoice/auto-print";
import { BOTH_PRINT_CSS } from "@/components/admin/invoice/print-styles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tax Invoice + Shipping Label", robots: { index: false, follow: false } };

export default async function PrintBothPage({ params }: { params: Promise<{ orderNo: string }> }) {
  const session = await getAdminSession();
  const { orderNo } = await params;
  const decoded = decodeURIComponent(orderNo);
  if (!session) redirect(`/admin/login?next=${encodeURIComponent(`/admin/invoice/${orderNo}/both`)}`);
  if (!hasPermission(session, "orders:read")) redirect("/admin");

  const [invoice, shipping] = await Promise.all([getInvoice(decoded), buildShippingInvoice(decoded)]);
  const missing = !invoice ? "tax invoice" : !shipping ? "shipping label" : null;

  return (
    <div className="invoice-print-root min-h-screen bg-[#ececec]">
      <style>{BOTH_PRINT_CSS}</style>
      <InvoiceActions orderNo={decoded} invoiceNo={invoice?.invoiceNo ?? decoded} kind="both" />
      {missing ? (
        <main className="mx-auto max-w-md px-6 py-16 text-center">
          <h1 className="text-lg font-semibold text-ink">Cannot print both</h1>
          <p className="mt-2 text-sm text-muted">
            The {missing} could not be generated for this order.
          </p>
          <Link
            href={`/admin/orders/${encodeURIComponent(decoded)}`}
            className="mt-6 inline-block rounded-sm bg-olive px-4 py-2 text-xs font-semibold uppercase tracking-widest text-white"
          >
            Back to Order
          </Link>
        </main>
      ) : (
        <>
          <AutoPrint />
          <main className="space-y-6 px-3 py-6 print:p-0">
            <div className="doc-tax mx-auto w-fit">
              <TaxInvoiceDocument snapshot={invoice!.snapshot} />
            </div>
            <div className="doc-label mx-auto w-fit">
              <ShippingInvoiceDocument data={shipping!} />
            </div>
          </main>
        </>
      )}
    </div>
  );
}
