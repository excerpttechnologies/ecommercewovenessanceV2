"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Order } from "@/domain/types";
import { api } from "@/hooks/api";
import { askConfirm } from "@/store/confirm";
import {
  INDIA_POST_NEXT,
  INDIA_POST_SERVICES,
  INDIA_POST_TRACKING_URL,
  isValidTrackingNo,
  manualStep,
  normalizeTrackingNo,
} from "@/lib/india-post";

const SHIPPABLE = ["Confirmed", "Packed"];
const SWITCHABLE = ["Confirmed", "Packed", "Shipped"];

/** Today as yyyy-mm-dd in the browser's own time zone (for the date input). */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * "Shipping" box in the Manage order popup: ship a parcel by India Post by hand,
 * then move it along (In transit → Out for delivery → Delivered).
 * Shiprocket stays on the full Manage order page; nothing here calls it.
 */
export function IndiaPostBox({ order }: { order: Order & { isWebsite?: boolean } }) {
  const qc = useQueryClient();
  const shipping = order.shipping;
  const manual = shipping?.manual;
  const isIndiaPost = shipping?.provider === "india_post" && Boolean(manual);
  const shiprocketAwb = !isIndiaPost ? (shipping?.awbNo ?? order.awbNo) : undefined;

  const [editing, setEditing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [trackingNo, setTrackingNo] = useState(manual?.trackingNo ?? "");
  const [service, setService] = useState<string>(manual?.service ?? "Speed Post");
  const [postedAt, setPostedAt] = useState(manual?.postedAt ? manual.postedAt.slice(0, 10) : today());
  const [postage, setPostage] = useState(manual?.postage != null ? String(manual.postage) : "");
  const [note, setNote] = useState(manual?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function send(json: Record<string, unknown>, success: string) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await api(`/api/v1/admin/orders/${encodeURIComponent(order.orderNo)}/india-post`, { method: "POST", json });
      setDone(success);
      setEditing(false);
      setSwitching(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "order"] }),
        qc.invalidateQueries({ queryKey: ["admin", "orders"] }),
      ]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const number = normalizeTrackingNo(trackingNo);
    if (!number) return setError("Enter the tracking number from the post office receipt.");
    if (!isValidTrackingNo(number)) return setError("Use the India Post format: 2 letters, 9 numbers, then IN (like EM123456789IN).");
    if (postage && !(Number(postage) >= 0)) return setError("Postage must be an amount in rupees, like 80.");
    const isSwitch = Boolean(!isIndiaPost && shiprocketAwb);
    if (
      !isIndiaPost &&
      !(await askConfirm({
        title: isSwitch ? "Switch from Shiprocket to India Post?" : "Mark as shipped by India Post?",
        message: isSwitch
          ? `Tracking number ${number}. This replaces Shiprocket AWB ${shiprocketAwb}, tries to cancel it in Shiprocket, and marks the order Shipped by India Post.`
          : `Tracking number ${number}. The order moves to Shipped and Shiprocket is turned off for it.`,
        confirmLabel: isSwitch ? "Yes, switch to India Post" : "Yes, mark shipped",
        danger: isSwitch,
      }))
    ) {
      return;
    }
    void send(
      {
        action: "ship",
        trackingNo: number,
        service,
        postedAt: postedAt || undefined,
        postage: postage || undefined,
        note,
        ...(isSwitch ? { replaceShiprocket: true } : {}),
      },
      isIndiaPost ? "Tracking details updated." : isSwitch ? "Switched to India Post and marked Shipped." : "Saved. The order is now Shipped.",
    );
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the number is still visible to copy by hand */
    }
  }

  const label = "mb-1 block text-xs text-muted";
  const field = "w-full rounded-sm border border-line bg-white px-2 py-1.5 text-sm";
  const btn = "rounded-sm border border-line px-3 py-1.5 text-sm hover:bg-ivory disabled:opacity-50";

  let content: React.ReactNode;
  if (!order.isWebsite) {
    content = <p className="text-sm text-muted">RetailERP orders are shipped from RetailERP.</p>;
  } else if (isIndiaPost && manual && !editing) {
    const step = manualStep(order.orderStatus, shipping?.status);
    const next = INDIA_POST_NEXT[step] ?? [];
    content = (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span>India Post · {manual.service}</span>
          <span className="flex items-center gap-2">
            <span className="font-mono">{manual.trackingNo}</span>
            <button type="button" className="text-xs text-olive underline underline-offset-2" onClick={() => copy(manual.trackingNo)}>
              {copied ? "Copied" : "Copy"}
            </button>
          </span>
          <span className="text-xs text-muted">
            {manual.postedAt ? `Posted ${new Date(manual.postedAt).toLocaleDateString("en-IN")}` : null}
            {manual.postage != null ? ` · ₹${manual.postage}` : null}
          </span>
          <a href={INDIA_POST_TRACKING_URL} target="_blank" rel="noopener noreferrer" className="text-sm text-olive underline underline-offset-2">
            Track on India Post
          </a>
        </div>
        {manual.note && <p className="text-xs italic text-muted">{manual.note}</p>}
        {next.length > 0 ? (
          <div>
            <p className="mb-2 text-[10px] uppercase tracking-[0.18em] text-muted">Update status · now {step}</p>
            <div className="flex flex-wrap gap-2">
              {next.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={btn}
                  disabled={busy}
                  onClick={async () => {
                    if (s === "Delivered" && !(await askConfirm({ title: "Mark as Delivered?", message: "This locks the order and can't be undone.", confirmLabel: "Yes, delivered", danger: true }))) return;
                    void send({ action: "status", step: s }, `Status changed to ${s}.`);
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">{step === "Delivered" ? "Delivered. The status is locked." : `Status: ${step}`}</p>
        )}
        {step !== "Delivered" && (
          <button type="button" className="text-xs text-olive underline underline-offset-2" onClick={() => { setEditing(true); setDone(null); }}>
            Edit tracking details
          </button>
        )}
      </div>
    );
  } else if (shiprocketAwb && !switching) {
    const canSwitch = SWITCHABLE.includes(order.orderStatus);
    content = (
      <div className="space-y-2 text-sm">
        <p>
          {shipping?.courierName ?? order.courierName ?? "Courier"} · AWB <span className="font-mono">{shiprocketAwb}</span>
          <span className="block text-xs text-muted">Booked through Shiprocket. Use Manage order for Shiprocket actions.</span>
        </p>
        {canSwitch && (
          <button
            type="button"
            className="text-xs text-olive underline underline-offset-2"
            onClick={() => { setSwitching(true); setError(null); setDone(null); }}
          >
            Shipped by India Post instead?
          </button>
        )}
      </div>
    );
  } else if (order.orderStatus === "Cancelled" || order.orderStatus === "Returned") {
    content = <p className="text-sm text-muted">This order is {order.orderStatus.toLowerCase()}, so it can&apos;t be shipped.</p>;
  } else if (!isIndiaPost && !SHIPPABLE.includes(order.orderStatus)) {
    content = (
      <p className="text-sm text-muted">
        {order.orderStatus === "Placed" ? "Waiting for payment or confirmation. It can be shipped once it is Confirmed or Packed." : `Status: ${order.orderStatus}`}
      </p>
    );
  } else if (!isIndiaPost && order.paymentStatus !== "Paid" && order.paymentMode !== "COD") {
    content = <p className="text-sm text-muted">This order isn&apos;t paid yet, so it can&apos;t be shipped.</p>;
  } else {
    content = (
      <div className="space-y-3">
        {!isIndiaPost && (
          <p className="text-sm text-muted">
            {shiprocketAwb ? (
              <>Replacing Shiprocket AWB <span className="font-mono">{shiprocketAwb}</span>. Saving tries to cancel Shiprocket and marks this order Shipped via India Post.</>
            ) : (
              <>
                Post the parcel at the post office, then enter the receipt details here.
                {shipping?.shiprocketShipmentId ? " A Shiprocket shipment was started but has no AWB; saving here turns Shiprocket off for this order." : ""}
              </>
            )}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className={label}>Tracking number *</span>
            <input
              className={`${field} font-mono uppercase`}
              value={trackingNo}
              onChange={(e) => { setTrackingNo(e.target.value); setError(null); }}
              placeholder="EM123456789IN"
              maxLength={20}
              autoComplete="off"
            />
          </label>
          <label className="block">
            <span className={label}>Service</span>
            <select className={field} value={service} onChange={(e) => setService(e.target.value)}>
              {INDIA_POST_SERVICES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={label}>Date posted</span>
            <input type="date" className={field} value={postedAt} max={today()} onChange={(e) => setPostedAt(e.target.value)} />
          </label>
          <label className="block">
            <span className={label}>Postage paid (₹)</span>
            <input className={field} inputMode="decimal" value={postage} onChange={(e) => { setPostage(e.target.value); setError(null); }} placeholder="80" />
          </label>
          <label className="block sm:col-span-2">
            <span className={label}>Note (optional)</span>
            <input className={field} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Posted at Mylapore post office" />
          </label>
        </div>
        <div className="flex justify-end gap-2">
          {(editing || switching) && (
            <button type="button" className={btn} disabled={busy} onClick={() => { setEditing(false); setSwitching(false); setError(null); }}>
              Cancel
            </button>
          )}
          <button type="button" className="rounded-sm bg-ink px-3 py-1.5 text-sm text-white disabled:opacity-50" disabled={busy} onClick={save}>
            {busy ? "Saving…" : isIndiaPost ? "Save changes" : shiprocketAwb ? "Save & switch to India Post" : "Save and mark shipped"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-sm border border-line p-4">
      <p className="mb-3 text-[10px] uppercase tracking-[0.18em] text-muted">Shipping · India Post</p>
      {content}
      {error && <p role="alert" className="mt-3 rounded-sm bg-red-50 p-2 text-xs text-red-800">{error}</p>}
      {done && <p role="status" className="mt-3 rounded-sm bg-green-50 p-2 text-xs text-green-800">{done}</p>}
    </div>
  );
}
