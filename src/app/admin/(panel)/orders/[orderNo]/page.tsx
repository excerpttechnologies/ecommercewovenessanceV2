// "use client";
// import { useQuery } from "@tanstack/react-query";
// import Link from "next/link";
// import { useParams } from "next/navigation";
// import type { Customer, Order } from "@/domain/types";
// import { api } from "@/hooks/api";
// import { formatINR } from "@/lib/utils";
// import { PageHeader } from "@/components/admin/table";
// import { OrderTimeline, orderTone } from "@/components/account/order-status";
// import { Badge } from "@/components/ui/badge";

// type Detail = Order & { customer: Customer | null; allowedTransitions: string[]; staffLinks?: Record<string, string> };

// export default function OrderDetail() {
//   const { orderNo } = useParams<{ orderNo: string }>();
//   const { data: o, error } = useQuery({ queryKey: ["admin", "order", orderNo], queryFn: async () => (await api<Detail>(`/api/v1/admin/orders/${orderNo}`)).data });
//   if (error) return <p className="text-sm text-red-700">{(error as Error).message}</p>;
//   if (!o) return <p className="text-sm text-muted">Loading…</p>;
//   const a = o.shippingAddress;
//   return (
//     <div>
//       <PageHeader title={o.orderNo} subtitle={`${o.createdAt ? new Date(o.createdAt).toLocaleString("en-IN") : ""} · ${o.paymentMode} · payment ${o.paymentStatus}${o.couponCode ? ` · coupon ${o.couponCode}` : ""}`}>
//         <Badge tone={orderTone(o.orderStatus)}>{o.orderStatus}</Badge>
//         <Link href="/admin/orders" className="text-xs uppercase tracking-widest text-muted hover:text-olive">← All orders</Link>
//       </PageHeader>
//       <div className="rounded-sm border border-line p-4"><OrderTimeline status={o.orderStatus} /></div>
//       <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
//         <div className="space-y-6">
//           <table className="w-full text-sm">
//             <thead className="text-left text-[10px] uppercase tracking-widest text-muted"><tr><th className="py-1">Item</th><th>Qty</th><th>Rate</th><th className="text-right">Amount</th></tr></thead>
//             <tbody className="divide-y divide-line">
//               {o.items.map((it) => <tr key={it.sku}><td className="py-2">{it.name}<span className="block font-mono text-xs text-muted">Item Code: {it.sku}</span></td><td>{it.qty}</td><td>{formatINR(it.rate)}</td><td className="text-right">{formatINR(it.amount)}</td></tr>)}
//             </tbody>
//             <tfoot className="text-sm">
//               <tr><td colSpan={3} className="pt-3 text-right text-muted">Subtotal</td><td className="pt-3 text-right">{formatINR(o.subTotal)}</td></tr>
//               {o.discountTotal > 0 && <tr><td colSpan={3} className="text-right text-muted">Discount</td><td className="text-right">− {formatINR(o.discountTotal)}</td></tr>}
//               <tr><td colSpan={3} className="text-right text-muted">Shipping</td><td className="text-right">{formatINR(o.shippingCharge)}</td></tr>
//               <tr><td colSpan={3} className="text-right text-muted">GST (included)</td><td className="text-right">{formatINR(o.gstTotal)}</td></tr>
//               <tr className="font-medium"><td colSpan={3} className="text-right">Total</td><td className="text-right">{formatINR(o.netAmount)}</td></tr>
//             </tfoot>
//           </table>
//           {(o.statusHistory?.length ?? 0) > 0 && (
//             <div>
//               <p className="mb-2 text-[10px] uppercase tracking-widest text-muted">History</p>
//               <ul className="space-y-1 text-xs">{[...(o.statusHistory ?? [])].reverse().map((historyEntry, index) => {
//                 const staffId = historyEntry.by ? o.staffLinks?.[historyEntry.by.toLowerCase()] : undefined;
//                 return <li key={index}><b>{historyEntry.status}</b> · {historyEntry.at ? new Date(historyEntry.at).toLocaleString("en-IN") : ""}{historyEntry.by ? <> · {staffId ? <Link href={`/admin/staff/${staffId}`} className="text-olive underline underline-offset-2">{historyEntry.by}</Link> : historyEntry.by}</> : null}{historyEntry.note ? ` — ${historyEntry.note}` : ""}</li>;
//               })}</ul>
//             </div>
//           )}
//         </div>
//         <div className="space-y-4">
//           <div className="rounded-sm border border-line p-4 text-sm">
//             <p className="mb-1 text-[10px] uppercase tracking-widest text-muted">Customer</p>
//             <p className="font-medium">{o.customer?.name ?? a.name}</p>
//             <p className="text-muted">{o.customer?.mobile ?? a.phone}{o.customer?.email ? ` · ${o.customer.email}` : ""}</p>
//             <p className="mt-3 mb-1 text-[10px] uppercase tracking-widest text-muted">Ship to</p>
//             <p>{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.pincode}<br />{a.phone}</p>
//             {o.awbNo && <p className="mt-3 text-xs">AWB: <b>{o.awbNo}</b></p>}
//           </div>
//           <p className="rounded-sm border border-line bg-ivory p-4 text-sm text-muted">
//             RetailERP order records are read-only here. Update status and tracking in RetailERP.
//           </p>
//         </div>
//       </div>
//     </div>
//   );
// }


/////////////////////////////////////////////////////////////////////////


///////////////////////////////////////////////////////////

"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Customer, Order } from "@/domain/types";
import { api } from "@/hooks/api";
import { formatINR } from "@/lib/utils";
import { SHIPPING_STATUS_LABELS } from "@/lib/order-shipping";
import { cleanOrderHistoryNote } from "@/lib/india-post";
import { isShiprocketActive } from "@/lib/shipping-settings";
import type { OrderSummary } from "@/lib/order-summary";
import { PageHeader } from "@/components/admin/table";
import { OrderTimeline, orderTone } from "@/components/account/order-status";
import { OrderSubtotal, IncludedGstNote } from "@/components/account/order-subtotal";
import { OrderItemImage } from "@/components/ui/order-item-image";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { IndiaPostBox } from "@/components/admin/india-post-box";
import { askConfirm } from "@/store/confirm";

type Detail = Order & {
  customer: Customer | null;
  allowedTransitions: string[];
  staffLinks?: Record<string, string>;
  isWebsite?: boolean;
  /** Canonical money view shared with the listing and the invoices. */
  summary?: OrderSummary;
  stock?: {
    status: string;
    trigger?: string | null;
    attempts?: number;
    processedAt?: string | null;
    restoredAt?: string | null;
    restoredBy?: string | null;
    lastError?: string | null;
    processing?: boolean;
    lines?: {
      index: number;
      sku: string;
      name?: string;
      qty: number;
      availableStockAfter?: number | null;
      allocations: {
        barcodeLabelId: string;
        barcode: string;
        itemCode?: string;
        qty: number;
        onHand?: number;
        availableStockAfter?: number;
        current?: { onHand: number; committed: number; available: number } | null;
      }[];
    }[];
  } | null;
  stockMovements?: {
    idempotencyKey: string;
    movementType: string;
    direction: string;
    status: string;
    sku: string;
    barcode?: string;
    qty: number;
    createdAt?: string;
  }[];
  shiprocketShipmentId?: number | string | null;
  courierName?: string | null;
  whatsappNotification?: {
    status: "PENDING" | "SENT" | "FAILED" | "SKIPPED";
    mobileMasked: string | null;
    templateName: string | null;
    providerMessageId: string | null;
    attempts: number;
    sentAt: string | null;
    lastAttemptAt: string | null;
    failureReason: string | null;
    retryable: boolean;
    canRetry: boolean;
  } | null;
};

const btn = "w-full rounded-sm border border-line px-3 py-2 text-xs uppercase tracking-widest hover:bg-ivory disabled:opacity-50";
const btnMain = "w-full rounded-sm bg-olive px-3 py-2 text-xs uppercase tracking-widest text-white hover:opacity-90 disabled:opacity-50";
const btnBlack = "w-full rounded-sm bg-black px-3 py-2 text-xs font-bold uppercase tracking-widest text-white hover:bg-neutral-800 disabled:opacity-50";
const btnDanger = "w-full rounded-sm border border-red-200 px-3 py-2 text-xs uppercase tracking-widest text-red-700 hover:bg-red-50 disabled:opacity-50";

const SHIPPING_TONE: Record<string, BadgeTone> = {
  delivered: "green",
  returned: "green",
  rto_delivered: "green",
  in_transit: "blue",
  out_for_delivery: "blue",
  rto_in_transit: "blue",
  pickup_scheduled: "blue",
  awb_assigned: "blue",
  created: "muted",
  not_created: "muted",
  creating: "muted",
  failed: "red",
  cancelled: "red",
  undelivered: "red",
};

const INVENTORY_TONE: Record<string, BadgeTone> = {
  Pending: "muted",
  Reserved: "amber",
  Deducted: "green",
  Restored: "blue",
  Failed: "red",
};

const WHATSAPP_TONE: Record<string, BadgeTone> = {
  SENT: "green",
  PENDING: "amber",
  FAILED: "red",
  SKIPPED: "muted",
};

export default function OrderDetail() {
  const { orderNo } = useParams<{ orderNo: string }>();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceMsg, setInvoiceMsg] = useState<string | null>(null);

  const { data: o, error } = useQuery({
    queryKey: ["admin", "order", orderNo],
    queryFn: async () => (await api<Detail>(`/api/v1/admin/orders/${orderNo}`)).data,
  });

  async function run(url: string, method: "POST" | "PATCH", body?: object, okText?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.ok === false) {
        setMsg({ ok: false, text: j?.error?.message ?? j?.message ?? "Something went wrong" });
      } else {
        setMsg({ ok: true, text: okText ?? "Done" });
        await qc.invalidateQueries({ queryKey: ["admin", "order", orderNo] });
        await qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      }
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  /** Open the A4 shipping invoice (parcel copy). It is rebuilt from live shipment data each time. */
  function generateShippingInvoice() {
    window.open(`/admin/invoice/${encodeURIComponent(String(orderNo))}/shipping`, "_blank");
  }

  /** Issue (or reopen) this order's tax invoice and show the printable A4 preview in a new tab. */
  async function generateTaxInvoice() {
    setInvoiceBusy(true);
    setInvoiceMsg(null);
    // Opened before the request so the browser treats it as a click-initiated tab.
    const tab = window.open("", "_blank");
    try {
      const res = await fetch(`/api/v1/admin/orders/${orderNo}/invoice`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.ok === false) {
        tab?.close();
        setInvoiceMsg(j?.error?.message ?? "Could not generate the tax invoice");
        return;
      }
      const url = j?.data?.url ?? `/admin/invoice/${encodeURIComponent(orderNo)}`;
      if (tab) tab.location.href = url;
      else window.open(url, "_blank");
    } catch (e) {
      tab?.close();
      setInvoiceMsg((e as Error).message);
    } finally {
      setInvoiceBusy(false);
    }
  }

  /** Issue the tax invoice (idempotent), then open the combined tax invoice + shipping label print view. */
  async function printBoth() {
    setInvoiceBusy(true);
    setInvoiceMsg(null);
    const tab = window.open("", "_blank");
    try {
      const res = await fetch(`/api/v1/admin/orders/${orderNo}/invoice`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.ok === false) {
        tab?.close();
        setInvoiceMsg(j?.error?.message ?? "Could not generate the tax invoice");
        return;
      }
      const url = `/admin/invoice/${encodeURIComponent(orderNo)}/both`;
      if (tab) tab.location.href = url;
      else window.open(url, "_blank");
    } catch (e) {
      tab?.close();
      setInvoiceMsg((e as Error).message);
    } finally {
      setInvoiceBusy(false);
    }
  }

  if (error) return <p className="text-sm text-red-700">{(error as Error).message}</p>;
  if (!o) return <p className="text-sm text-muted">Loading…</p>;
  const a = o.shippingAddress;
  const shipping = o.shipping;
  const shipmentId = shipping?.shiprocketShipmentId ?? o.shiprocketShipmentId;
  const awbNo = shipping?.awbNo ?? o.awbNo;
  const courierName = shipping?.courierName ?? o.courierName;
  const shiprocketActive = isShiprocketActive();
  // [INDIA POST] Posted by hand: Shiprocket buttons are hidden when disabled or on India Post orders.
  const indiaPost = shipping?.provider === "india_post";
  const canShip = shiprocketActive && !indiaPost && o.isWebsite && !shipmentId && ["Placed", "Confirmed", "Packed"].includes(o.orderStatus) && !["Cancelled", "Returned"].includes(o.orderStatus);
  const statusButtons = (o.allowedTransitions ?? []).filter((s) => s !== "Cancelled");
  const canCancel = (o.allowedTransitions ?? []).includes("Cancelled");
  const act = (action: string, okText: string, extra: Record<string, unknown> = {}) =>
    run(`/api/v1/admin/orders/${orderNo}/ship`, "POST", { action, ...extra }, okText);
  const inv = (action: "process" | "restore") =>
    run(
      `/api/v1/admin/orders/${orderNo}/inventory`,
      "POST",
      // `force` only clears a stale processing lock; sending it unconditionally would let two
      // concurrent clicks process the same order twice.
      { action, ...(o.stock?.processing ? { force: true } : {}) },
      action === "restore" ? "Stock released" : "Stock processed",
    );
  const trackingEvents = [...(shipping?.trackingEvents ?? [])].reverse();

  return (
    <div>
      <PageHeader title={o.erpInvoiceNo || "Not billed"} subtitle={`${o.createdAt ? new Date(o.createdAt).toLocaleString("en-IN") : ""} · ${o.paymentMode} · payment ${o.paymentStatus}${o.couponCode ? ` · coupon ${o.couponCode}` : ""}`}>
        <Badge tone={orderTone(o.orderStatus)}>{o.orderStatus}</Badge>
        <Link href="/admin/orders" className="text-xs uppercase tracking-widest text-muted hover:text-olive">← All orders</Link>
      </PageHeader>
      <div className="rounded-sm border border-line p-4"><OrderTimeline status={o.orderStatus} /></div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <table className="w-full text-sm">
            <thead className="text-left text-[10px] uppercase tracking-widest text-muted"><tr><th className="py-1">Item</th><th>Qty</th><th>Rate</th><th className="text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-line">
              {o.items.map((it, idx) => (
                <tr key={`${it.sku}-${idx}`}>
                  <td className="py-2">
                    <div className="flex items-center gap-3">
                      <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-sm border border-line bg-ivory">
                        <OrderItemImage src={it.image} sku={it.sku} alt={it.name || `Code ${it.sku}`} sizes="44px" compact />
                      </span>
                      <div className="min-w-0">
                        <span>{it.name}</span>
                        <span className="block font-mono text-xs text-muted">Item Code: {it.sku}</span>
                      </div>
                    </div>
                  </td>
                  <td className="align-middle">{it.qty}</td>
                  <td className="align-middle">{formatINR(it.rate)}</td>
                  <td className="align-middle text-right">{formatINR(it.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="text-sm">
              <OrderSubtotal layout="table" subtotal={o.summary?.subTotal ?? o.subTotal} gstTotal={o.summary?.gstTotal ?? o.gstTotal} />
              {(o.summary?.discountTotal ?? o.discountTotal) > 0 && <tr><td colSpan={3} className="text-right text-muted">Discount</td><td className="text-right">− {formatINR(o.summary?.discountTotal ?? o.discountTotal)}</td></tr>}
              <tr><td colSpan={3} className="text-right text-muted">Shipping</td><td className="text-right">{formatINR(o.summary?.shippingCharge ?? o.shippingCharge)}<IncludedGstNote gross={o.summary?.shippingCharge ?? o.shippingCharge} /></td></tr>
              <tr className="font-medium"><td colSpan={3} className="text-right">Total</td><td className="text-right">{formatINR(o.summary?.netAmount ?? o.netAmount)}</td></tr>
            </tfoot>
          </table>
          {(o.statusHistory?.length ?? 0) > 0 && (
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-widest text-muted">History</p>
              <ul className="space-y-1 text-xs">{[...(o.statusHistory ?? [])].reverse().map((historyEntry, index) => {
                const staffId = historyEntry.by ? o.staffLinks?.[historyEntry.by.toLowerCase()] : undefined;
                const displayNote = cleanOrderHistoryNote(historyEntry.note, { isIndiaPost: indiaPost, shiprocketActive });
                return <li key={index}><b>{historyEntry.status}</b> · {historyEntry.at ? new Date(historyEntry.at).toLocaleString("en-IN") : ""}{historyEntry.by ? <> · {staffId ? <Link href={`/admin/staff/${staffId}`} className="text-olive underline underline-offset-2">{historyEntry.by}</Link> : historyEntry.by}</> : null}{displayNote ? ` — ${displayNote}` : ""}</li>;
              })}</ul>
            </div>
          )}
        </div>
        <div className="space-y-4">
          <div className="rounded-sm border border-line p-4 text-sm">
            <p className="mb-1 text-[10px] uppercase tracking-widest text-muted">Customer</p>
            <p className="font-medium">{o.customer?.name ?? a.name}</p>
            <p className="text-muted">{o.customer?.mobile ?? a.phone}{o.customer?.email ? ` · ${o.customer.email}` : ""}</p>
            <p className="mt-3 mb-1 text-[10px] uppercase tracking-widest text-muted">Ship to</p>
            <p>{a.line1}{a.line2 ? `, ${a.line2}` : ""}<br />{a.city}, {a.state} {a.pincode}<br />{a.phone}</p>
            {o.awbNo && <p className="mt-3 text-xs">AWB: <b>{o.awbNo}</b>{o.courierName ? ` · ${o.courierName}` : ""}</p>}
          </div>

          <div className="space-y-2 rounded-sm border border-line p-4 text-sm">
            <p className="text-[10px] uppercase tracking-widest text-muted">Invoices</p>
            <button className={btnMain} disabled={invoiceBusy} onClick={generateTaxInvoice}>
              {invoiceBusy ? "Opening…" : "Print Tax Invoice"}
            </button>
            <button className={btn} onClick={generateShippingInvoice}>
              Print Shipping Invoice
            </button>
            <button className={btnBlack} disabled={invoiceBusy} onClick={printBoth}>
              {invoiceBusy ? "Opening…" : "Print Both (Tax Invoice + Shipping Label)"}
            </button>
            <p className="text-xs text-muted">
              The first two open as separate documents in a new tab. “Print Both” opens one PDF —
              page 1 is the tax invoice, page 2 is the shipping invoice — and opens the
              print dialog automatically. The tax invoice is numbered once and keeps the same
              number when reopened.
            </p>
            {invoiceMsg && <p role="alert" className="text-xs text-red-700">{invoiceMsg}</p>}
          </div>

          {o.isWebsite && (
            <div className="space-y-2 rounded-sm border border-line p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-widest text-muted">WhatsApp notification</p>
                <Badge tone={WHATSAPP_TONE[o.whatsappNotification?.status ?? "SKIPPED"] ?? "muted"}>
                  {o.whatsappNotification?.status ?? "Not sent"}
                </Badge>
              </div>
              {o.whatsappNotification ? (
                <dl className="space-y-1 text-xs text-ink/80">
                  {o.whatsappNotification.mobileMasked && (
                    <div className="flex justify-between gap-3"><dt className="text-muted">Number</dt><dd className="text-right font-mono">{o.whatsappNotification.mobileMasked}</dd></div>
                  )}
                  {o.whatsappNotification.templateName && (
                    <div className="flex justify-between gap-3"><dt className="text-muted">Template</dt><dd className="text-right font-mono">{o.whatsappNotification.templateName}</dd></div>
                  )}
                  {o.whatsappNotification.sentAt && (
                    <div className="flex justify-between gap-3"><dt className="text-muted">Sent</dt><dd className="text-right">{new Date(o.whatsappNotification.sentAt).toLocaleString("en-IN")}</dd></div>
                  )}
                  {!o.whatsappNotification.sentAt && o.whatsappNotification.lastAttemptAt && (
                    <div className="flex justify-between gap-3"><dt className="text-muted">Last attempt</dt><dd className="text-right">{new Date(o.whatsappNotification.lastAttemptAt).toLocaleString("en-IN")}</dd></div>
                  )}
                  {o.whatsappNotification.providerMessageId && (
                    <div className="flex justify-between gap-3"><dt className="text-muted">Message ID</dt><dd className="max-w-[190px] break-all text-right font-mono">{o.whatsappNotification.providerMessageId}</dd></div>
                  )}
                  <div className="flex justify-between gap-3"><dt className="text-muted">Attempts</dt><dd className="text-right">{o.whatsappNotification.attempts}</dd></div>
                  {o.whatsappNotification.failureReason && (
                    <p role="alert" className="rounded-sm bg-red-50 p-2 text-red-800">{o.whatsappNotification.failureReason}</p>
                  )}
                </dl>
              ) : (
                <p className="text-xs text-muted">
                  {o.paymentStatus === "Paid"
                    ? "A payment confirmation is sent automatically. If it is missing, send it below."
                    : "The confirmation is sent only after the payment is verified and the order is marked Paid."}
                </p>
              )}
              {o.paymentStatus === "Paid" && (!o.whatsappNotification || o.whatsappNotification.canRetry) && (
                <button className={btn} disabled={busy} onClick={() => act("whatsapp", "WhatsApp payment confirmation sent")}>
                  {o.whatsappNotification ? "Retry WhatsApp message" : "Send WhatsApp confirmation"}
                </button>
              )}
            </div>
          )}

          {o.isWebsite && (
            <div className="space-y-2 rounded-sm border border-line p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-widest text-muted">Stock &amp; movements</p>
                <Badge tone={INVENTORY_TONE[o.stock?.status ?? "Pending"] ?? "muted"}>{o.stock?.status ?? "Pending"}</Badge>
              </div>
              <dl className="space-y-1 text-xs text-ink/80">
                {o.stock?.trigger && <div className="flex justify-between gap-3"><dt className="text-muted">Trigger</dt><dd className="text-right font-mono">{o.stock.trigger}</dd></div>}
                {o.stock?.processedAt && <div className="flex justify-between gap-3"><dt className="text-muted">Processed</dt><dd className="text-right">{new Date(o.stock.processedAt).toLocaleString("en-IN")}</dd></div>}
                {o.stock?.restoredAt && <div className="flex justify-between gap-3"><dt className="text-muted">Restored</dt><dd className="text-right">{o.stock.restoredBy ? `${o.stock.restoredBy} · ` : ""}{new Date(o.stock.restoredAt).toLocaleString("en-IN")}</dd></div>}
                {!!o.stock?.attempts && <div className="flex justify-between gap-3"><dt className="text-muted">Attempts</dt><dd className="text-right">{o.stock.attempts}</dd></div>}
                {o.stock?.processing && <div className="flex justify-between gap-3"><dt className="text-muted">Processing</dt><dd className="text-right">in progress</dd></div>}
              </dl>
              {o.stock?.lastError && <p role="alert" className="rounded-sm bg-red-50 p-2 text-xs text-red-800">{o.stock.lastError}</p>}
              {(o.stock?.lines ?? []).length > 0 && (
                <ul className="space-y-2 text-xs">
                  {(o.stock?.lines ?? []).map((line) => (
                    <li key={`${line.index}-${line.sku}`} className="rounded-sm bg-ivory/70 p-2">
                      <p className="font-medium">{line.sku} · qty {line.qty}</p>
                      {(line.allocations ?? []).map((allocation) => (
                        <p key={allocation.barcodeLabelId} className="text-muted">
                          barcode {allocation.barcode || "—"} · taken {allocation.qty}
                          {allocation.current
                            ? ` · available now ${allocation.current.available}`
                            : allocation.availableStockAfter != null
                              ? ` · available after ${allocation.availableStockAfter}`
                              : ""}
                        </p>
                      ))}
                    </li>
                  ))}
                </ul>
              )}
              {(o.stockMovements?.length ?? 0) > 0 ? (
                <ol className="space-y-1 text-xs">
                  {(o.stockMovements ?? []).map((movement) => (
                    <li key={movement.idempotencyKey} className="flex items-baseline justify-between gap-2">
                      <span><b>{movement.movementType}</b> · {movement.sku}{movement.barcode ? ` · ${movement.barcode}` : ""}</span>
                      <span className="text-muted">{movement.direction} {movement.qty} · {movement.status}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="text-xs text-muted">No stock movements recorded for this order yet.</p>}
              {(o.stock?.status === "Failed" || o.stock?.status === "Reserved" || o.stock?.status === "Deducted") && (
                <div className="flex flex-wrap gap-2">
                  {o.stock?.status === "Failed" && <button className={btn} disabled={busy} onClick={() => inv("process")}>Retry stock processing</button>}
                  {o.stock?.status !== "Failed" && <button className={btn} disabled={busy} onClick={async () => { if (await askConfirm({ title: "Release the stock?", message: "The stock this order is holding goes back to inventory.", confirmLabel: "Yes, release" })) inv("restore"); }}>Release / restore stock</button>}
                </div>
              )}
            </div>
          )}

          {o.isWebsite ? (
            <>
            <div className="space-y-3 rounded-sm border border-line p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-widest text-muted">Shipping</p>
                <Badge tone={SHIPPING_TONE[shipping?.status ?? "not_created"] ?? "muted"}>
                  {SHIPPING_STATUS_LABELS[shipping?.status ?? "not_created"] ?? "Not shipped"}
                </Badge>
              </div>
              <dl className="space-y-1 text-xs text-ink/80">
                {(courierName || (!shiprocketActive && !indiaPost && !awbNo)) && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Courier</dt>
                    <dd className="text-right font-medium">{courierName || "India Post"}</dd>
                  </div>
                )}
                {awbNo && <div className="flex justify-between gap-3"><dt className="text-muted">Tracking / AWB</dt><dd className="text-right font-mono">{awbNo}</dd></div>}
                {shiprocketActive && shipmentId && <div className="flex justify-between gap-3"><dt className="text-muted">Shipment ID</dt><dd className="text-right font-mono">{shipmentId}</dd></div>}
                {shipping?.etaDays ? <div className="flex justify-between gap-3"><dt className="text-muted">ETA</dt><dd className="text-right">{shipping.etaDays} days</dd></div> : null}
                {shipping?.package && <div className="flex justify-between gap-3"><dt className="text-muted">Package</dt><dd className="text-right">{shipping.package.weight} kg · {shipping.package.length}×{shipping.package.breadth}×{shipping.package.height} cm</dd></div>}
                {shipping?.quotedCharge != null && <div className="flex justify-between gap-3"><dt className="text-muted">Charged</dt><dd className="text-right">{formatINR(shipping.quotedCharge)}</dd></div>}
                {shipping?.pickupRequested ? <div className="flex justify-between gap-3"><dt className="text-muted">Pickup</dt><dd className="text-right">{shipping.pickupScheduledDate ?? "requested"}</dd></div> : null}
                {shipping?.returnStatus && <div className="flex justify-between gap-3"><dt className="text-muted">Return</dt><dd className="text-right">{shipping.returnStatus}{shipping.returnAwb ? ` · ${shipping.returnAwb}` : ""}</dd></div>}
              </dl>
              <div className="flex flex-wrap gap-2 text-xs">
                {shipping?.labelUrl && <a href={shipping.labelUrl} target="_blank" rel="noreferrer" className="font-semibold text-maroon hover:underline">Open label</a>}
                {shipping?.manifestUrl && <a href={shipping.manifestUrl} target="_blank" rel="noreferrer" className="font-semibold text-maroon hover:underline">Open manifest</a>}
                {shipping?.trackingUrl && <a href={shipping.trackingUrl} target="_blank" rel="noreferrer" className="font-semibold text-maroon hover:underline">Courier tracking</a>}
              </div>
              {shipping?.lastError && (
                <p role="alert" className="rounded-sm bg-red-50 p-2 text-xs text-red-800">{shipping.lastError.code}: {shipping.lastError.message}</p>
              )}
              {trackingEvents.length > 0 && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-[10px] uppercase tracking-widest text-muted">Tracking history ({trackingEvents.length})</summary>
                  <ol className="mt-2 space-y-2 border-l-2 border-line pl-3">
                    {trackingEvents.slice(0, 15).map((event, index) => (
                      <li key={`${event.date ?? ""}-${index}`}>
                        <p className="font-semibold">{event.status}</p>
                        {event.activity && <p className="text-muted">{event.activity}</p>}
                        <p className="text-[11px] text-muted">{[event.location, event.date].filter(Boolean).join(" · ")}</p>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
            <IndiaPostBox key={`${o.orderNo}-${shipping?.manual?.at ?? ""}`} order={o} />
            <div className="space-y-2 rounded-sm border border-line p-4">
              <p className="text-[10px] uppercase tracking-widest text-muted">Actions</p>
              {canShip && (
                <button className={btnMain} disabled={busy} onClick={() => act("create", "Shipment created in Shiprocket")}>
                  {busy ? "Please wait…" : "Create shipment"}
                </button>
              )}
              {(indiaPost || !shiprocketActive) && (
                <p className="text-xs text-muted">Use the Shipping · India Post box above to add tracking or update delivery status.</p>
              )}
              {shiprocketActive && !indiaPost && !!shipmentId && !awbNo && (
                <button className={btnMain} disabled={busy} onClick={() => act("awb", "AWB assigned")}>Assign courier & AWB</button>
              )}
              {shiprocketActive && !indiaPost && !!shipmentId && (
                <>
                  <button className={btn} disabled={busy} onClick={() => act("couriers", "Couriers loaded")}>Fetch couriers</button>
                  {awbNo && <button className={btn} disabled={busy} onClick={() => act("pickup", "Pickup scheduled")}>Schedule pickup</button>}
                  <button className={btn} disabled={busy} onClick={() => act("label", "Label generated")}>Generate shipping label</button>
                  <button className={btn} disabled={busy} onClick={() => act("manifest", "Manifest generated")}>Generate manifest</button>
                  <button className={btn} disabled={busy} onClick={() => act("tracking", "Tracking refreshed", { refresh: true })}>Refresh tracking</button>
                  {!shipping?.returnOrderId && o.orderStatus !== "Cancelled" && (
                    <button className={btn} disabled={busy} onClick={async () => { if (await askConfirm({ title: "Create a return shipment?", message: "Shiprocket will book a pickup to bring this parcel back to the warehouse.", confirmLabel: "Yes, create return" })) act("return", "Return shipment created"); }}>Create return</button>
                  )}
                  {o.orderStatus !== "Delivered" && o.orderStatus !== "Cancelled" && (
                    <button className={btnDanger} disabled={busy} onClick={async () => { if (await askConfirm({ title: "Cancel this shipment?", message: "This cancels it in Shiprocket and also cancels the order.", confirmLabel: "Yes, cancel shipment", cancelLabel: "Keep it", danger: true })) act("cancel", "Shipment cancelled"); }}>Cancel shipment</button>
                  )}
                </>
              )}
              {statusButtons.map((s) => (
                <button key={s} className={btn} disabled={busy} onClick={() => run(`/api/v1/admin/orders/${orderNo}`, "PATCH", { status: s }, `Marked ${s}`)}>
                  Mark {s}
                </button>
              ))}
              {canCancel && (
                <button
                  className={`${btn} text-red-700`}
                  disabled={busy}
                  onClick={async () => { if (await askConfirm({ title: "Cancel this order?", confirmLabel: "Yes, cancel order", cancelLabel: "Keep it", danger: true })) run(`/api/v1/admin/orders/${orderNo}`, "PATCH", { status: "Cancelled" }, "Order cancelled"); }}
                >
                  Cancel order
                </button>
              )}
              {!canShip && !shipmentId && statusButtons.length === 0 && !canCancel && <p className="text-xs text-muted">No more actions for this order.</p>}
              {msg && <p className={`text-xs ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
            </div>
            </>
          ) : (
            <p className="rounded-sm border border-line bg-ivory p-4 text-sm text-muted">
              RetailERP order records are read-only here. Update status and tracking in RetailERP.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}