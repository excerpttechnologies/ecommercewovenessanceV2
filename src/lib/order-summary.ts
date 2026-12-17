import type { Order } from "@/domain/types";
import { ERP_DEFAULT_GST_RATE, inclusiveGst } from "@/lib/invoice/calculate";

/**
 * One canonical money view of an order. The orders listing, the order details page and both
 * invoice documents read these numbers instead of each rebuilding them, so the screens cannot
 * drift apart.
 *
 * Stored order fields stay the source of truth; `itemTotal` is only used to report a stored
 * inconsistency back to the admin, never to silently replace what the customer was charged.
 */
export interface OrderSummary {
  itemCount: number;
  itemTotal: number;
  subTotal: number;
  lineDiscount: number;
  billDiscount: number;
  discountTotal: number;
  gstTotal: number;
  shippingCharge: number;
  netAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentKind: "PREPAID" | "COD" | "PARTIAL";
  /** Cash the courier must collect (0 for a fully paid order). */
  codCollect: number;
  /** True when subTotal − discountTotal + shipping differs from the stored netAmount. */
  amountsReconcile: boolean;
}

const r2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
const numeric = (value: unknown): number | null => {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const lineAmount = (item: Order["items"][number]) =>
  r2(numeric(item.amount) || (numeric(item.rate) ?? 0) * (numeric(item.qty) ?? 0));

export function summariseOrder(
  order: Order,
  opts: { amountPaid?: number; gstRates?: Map<string, number> } = {},
): OrderSummary {
  const items = Array.isArray(order.items) ? order.items : [];
  const itemCount = items.reduce((sum, item) => sum + (numeric(item.qty) ?? 0), 0);
  const itemTotal = r2(items.reduce((sum, item) => sum + lineAmount(item), 0));

  const storedSubTotal = numeric(order.subTotal);
  const subTotal = r2(storedSubTotal == null || (storedSubTotal === 0 && itemTotal > 0) ? itemTotal : storedSubTotal);
  const discountTotal = r2(Math.max(0, numeric(order.discountTotal) ?? 0));
  const shippingCharge = r2(Math.max(0, numeric(order.shippingCharge) ?? 0));
  // With ERP rates available the GST is recalculated from the price actually charged, so a wrong
  // stored total (for example a rate saved as 0.05% instead of 5%) cannot reach the invoice.
  const skus = items.map((item) => String(item.sku ?? "").trim());
  const allRated = opts.gstRates && items.length > 0 && skus.every((sku) => opts.gstRates?.has(sku));
  const rateGst = allRated
    ? r2(
        items.reduce(
          (sum, item) => sum + inclusiveGst(lineAmount(item), opts.gstRates!.get(String(item.sku).trim())!),
          0,
        ) * (subTotal > 0 ? Math.max(0, subTotal - discountTotal) / subTotal : 0),
      )
    : null;
  const storedGst = numeric(order.gstTotal);
  const lineGst = r2(items.reduce((sum, item) => sum + (numeric(item.gst) ?? 0), 0));
  const defaultRateGst = r2(
    items.reduce((sum, item) => sum + inclusiveGst(lineAmount(item), ERP_DEFAULT_GST_RATE), 0) *
      (subTotal > 0 ? Math.max(0, subTotal - discountTotal) / subTotal : 0),
  );
  const gstTotal = rateGst != null && rateGst > 0
    ? rateGst
    : r2(storedGst ?? (lineGst > 0 ? lineGst : defaultRateGst));
  const lineDiscount = r2(items.reduce((sum, item) => sum + Math.max(0, numeric(item.discount) ?? 0), 0));
  const calculatedNetAmount = r2(Math.max(0, subTotal - discountTotal) + shippingCharge);
  const storedNetAmount = numeric(order.netAmount);
  const netAmount = r2(
    storedNetAmount == null || (storedNetAmount === 0 && calculatedNetAmount > 0)
      ? calculatedNetAmount
      : storedNetAmount,
  );
  // Coupons are bill-level; anything above the line discounts is a bill discount.
  const billDiscount = r2(Math.max(0, discountTotal - lineDiscount));

  // Paid/Refunded orders were settled in full; a Pending order with a recorded part payment is partial.
  const paidRecorded = r2(Math.max(0, numeric(opts.amountPaid) ?? 0));
  const amountPaid =
    order.paymentStatus === "Paid"
      ? netAmount
      : order.paymentStatus === "Refunded"
        ? 0
        : Math.min(paidRecorded, netAmount);

  const balanceDue = r2(Math.max(0, netAmount - amountPaid));
  const paymentKind: OrderSummary["paymentKind"] =
    amountPaid <= 0
      ? "COD"
      : balanceDue <= 0
        ? "PREPAID"
        : "PARTIAL";

  return {
    itemCount,
    itemTotal,
    subTotal,
    lineDiscount,
    billDiscount,
    discountTotal,
    gstTotal,
    shippingCharge,
    netAmount,
    amountPaid,
    balanceDue,
    paymentKind,
    codCollect: paymentKind === "PREPAID" ? 0 : balanceDue,
    amountsReconcile: Math.abs(r2(subTotal - discountTotal + shippingCharge) - netAmount) < 0.01,
  };
}
