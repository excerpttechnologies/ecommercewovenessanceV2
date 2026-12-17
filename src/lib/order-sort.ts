import type { Order } from "@/domain/types";
import type { OrderSummary } from "@/lib/order-summary";

export const ORDER_SORT_KEYS = [
  "orderNo",
  "createdAt",
  "customer",
  "qty",
  "subTotal",
  "shippingCharge",
  "netAmount",
  "payment",
  "orderStatus",
  "inventory",
] as const;

export type OrderSortKey = (typeof ORDER_SORT_KEYS)[number];
export type OrderSortDir = "asc" | "desc";

const VALID_SORT_KEYS = new Set<string>(ORDER_SORT_KEYS);

/** Parse raw `sortBy` / `sortDir` query parameters safely with `createdAt desc` default. */
export function parseOrderSort(sortByRaw?: string | null, sortDirRaw?: string | null): {
  sortBy: OrderSortKey;
  sortDir: OrderSortDir;
} {
  const candidate = (sortByRaw ?? "").trim();
  const sortBy: OrderSortKey = VALID_SORT_KEYS.has(candidate) ? (candidate as OrderSortKey) : "createdAt";
  const dirCandidate = (sortDirRaw ?? "").trim().toLowerCase();
  const sortDir: OrderSortDir =
    dirCandidate === "asc" || dirCandidate === "desc"
      ? dirCandidate
      : sortBy === "createdAt"
        ? "desc"
        : "asc";
  return { sortBy, sortDir };
}

const compareText = (a?: string, b?: string) =>
  (a ?? "").localeCompare(b ?? "", "en", { sensitivity: "base", numeric: true });

const compareTime = (a?: string, b?: string) => {
  const ta = a ? new Date(a).getTime() : 0;
  const tb = b ? new Date(b).getTime() : 0;
  return (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
};

/** Sort orders using the exact values rendered in the admin Orders table. */
export function sortSummarisedOrders<T extends Order & { summary: OrderSummary }>(
  orders: T[],
  sortBy: OrderSortKey,
  sortDir: OrderSortDir,
): T[] {
  const factor = sortDir === "asc" ? 1 : -1;
  return [...orders].sort((a, b) => {
    let diff = 0;
    switch (sortBy) {
      case "orderNo":
        diff = compareText(a.erpInvoiceNo ?? "", b.erpInvoiceNo ?? "");
        break;
      case "createdAt":
        diff = compareTime(a.createdAt, b.createdAt);
        break;
      case "customer":
        diff = compareText(a.shippingAddress?.name, b.shippingAddress?.name);
        break;
      case "qty":
        diff = a.summary.itemCount - b.summary.itemCount;
        break;
      case "subTotal":
        diff = a.summary.subTotal - b.summary.subTotal;
        break;
      case "shippingCharge":
        diff = a.summary.shippingCharge - b.summary.shippingCharge;
        break;
      case "netAmount":
        diff = a.summary.netAmount - b.summary.netAmount;
        break;
      case "payment":
        diff =
          compareText(a.paymentStatus, b.paymentStatus) ||
          compareText(a.paymentMode, b.paymentMode);
        break;
      case "orderStatus":
        diff = compareText(a.orderStatus, b.orderStatus);
        break;
      case "inventory":
        diff = compareText(a.inventory?.status ?? "Pending", b.inventory?.status ?? "Pending");
        break;
    }
    if (diff !== 0) return diff * factor;
    // Tie-break newest first so equal values remain deterministic.
    return compareTime(b.createdAt, a.createdAt) || compareText(b.orderNo, a.orderNo);
  });
}
