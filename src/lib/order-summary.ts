import type { Order } from "@/domain/types";
import { inclusiveGst } from "@/lib/invoice/calculate";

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

export function summariseOrder(
  order: Order,
  opts: { amountPaid?: number; gstRates?: Map<string, number> } = {},
): OrderSummary {
  const items = Array.isArray(order.items) ? order.items : [];
  const itemCount = items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const itemTotal = r2(items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0));

  const subTotal = r2(Number(order.subTotal) || 0);
  const discountTotal = r2(Number(order.discountTotal) || 0);
  const shippingCharge = r2(Number(order.shippingCharge) || 0);
  // With ERP rates available the GST is recalculated from the price actually charged, so a wrong
  // stored total (for example a rate saved as 0.05% instead of 5%) cannot reach the invoice.
  const skus = items.map((item) => String(item.sku ?? "").trim());
  const allRated = opts.gstRates && items.length > 0 && skus.every((sku) => opts.gstRates?.has(sku));
  const rateGst = allRated
    ? r2(items.reduce((sum, item) => sum + inclusiveGst(Number(item.amount) || 0, opts.gstRates!.get(String(item.sku).trim())!), 0))
    : null;
  const gstTotal = rateGst != null && rateGst > 0 ? rateGst : r2(Number(order.gstTotal) || 0);
  const netAmount = r2(Number(order.netAmount) || 0);
  const lineDiscount = r2(items.reduce((sum, item) => sum + (Number(item.discount) || 0), 0));
  // Coupons are bill-level; anything above the line discounts is a bill discount.
  const billDiscount = r2(Math.max(0, discountTotal - lineDiscount));

  // Paid/Refunded orders were settled in full; a Pending order with a recorded part payment is partial.
  const paidRecorded = r2(Number(opts.amountPaid) || 0);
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
