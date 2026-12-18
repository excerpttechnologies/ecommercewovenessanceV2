import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdminSession, hasPermission } from "@/lib/auth";
import { buildShippingInvoice } from "@/lib/invoice/build";
import { ShippingInvoiceDocument } from "@/components/admin/invoice/shipping-invoice-document";
import { InvoiceActions } from "@/components/admin/invoice/invoice-actions";
import { SHIPPING_PRINT_CSS } from "@/components/admin/invoice/print-styles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shipping Invoice", robots: { index: false, follow: false } };

export default async function ShippingInvoicePage({ params }: { params: Promise<{ orderNo: string }> }) {
  const session = await getAdminSession();
  const { orderNo } = await params;
  const decoded = decodeURIComponent(orderNo);
  if (!session) redirect(`/admin/login?next=${encodeURIComponent(`/admin/invoice/${orderNo}/shipping`)}`);
  if (!hasPermission(session, "orders:read")) redirect("/admin");

  const data = await buildShippingInvoice(decoded);
  if (!data) {
    return (
      <main className="mx-auto max-w-md px-6 py-16 text-center">
        <style>{SHIPPING_PRINT_CSS}</style>
        <h1 className="text-lg font-semibold text-ink">Order not found</h1>
        <p className="mt-2 text-sm text-muted">The shipping invoice needs an existing order.</p>
      </main>
    );
  }

  return (
    <div className="invoice-print-root min-h-screen bg-[#ececec]">
      <style>{SHIPPING_PRINT_CSS}</style>
      <InvoiceActions orderNo={decoded} invoiceNo={data.shippingRef} kind="shipping" />
      <main className="overflow-x-auto px-3 py-6 print:p-0">
        <ShippingInvoiceDocument data={data} />
      </main>
    </div>
  );
}
