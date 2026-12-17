import { ADDRESS_FIELDS as A, ORDER_FIELDS as O } from "@/lib/erp-mapping";
import type { OrderSortDir, OrderSortKey } from "@/lib/order-sort";

const TEXT_SORT_KEYS = new Set<OrderSortKey>([
  "orderNo",
  "customer",
  "payment",
  "orderStatus",
  "inventory",
]);

/** Build the MongoDB sort specification (server-only, uses ERP field mapping). */
export function orderMongoSort(sortBy: OrderSortKey, sortDir: OrderSortDir): {
  sort: Record<string, 1 | -1>;
  isQtySort: boolean;
  isDisplayOrderSort: boolean;
  useCollation: boolean;
} {
  const dir: 1 | -1 = sortDir === "asc" ? 1 : -1;
  const tieBreak: Record<string, 1 | -1> = { [O.createdAt]: -1, _id: -1 };

  if (sortBy === "qty") {
    return { sort: { _sortQty: dir, ...tieBreak }, isQtySort: true, isDisplayOrderSort: false, useCollation: false };
  }
  if (sortBy === "orderNo") {
    return { sort: { _sortOrderNo: dir, ...tieBreak }, isQtySort: false, isDisplayOrderSort: true, useCollation: true };
  }
  if (sortBy === "createdAt") {
    return { sort: { [O.createdAt]: dir, _id: dir }, isQtySort: false, isDisplayOrderSort: false, useCollation: false };
  }

  const fieldMap: Record<Exclude<OrderSortKey, "qty" | "createdAt" | "orderNo">, Record<string, 1 | -1>> = {
    customer: { [`${O.shippingAddress}.${A.name}`]: dir },
    subTotal: { [O.subTotal]: dir },
    shippingCharge: { [O.shippingCharge]: dir },
    netAmount: { [O.netAmount]: dir },
    payment: { [O.paymentStatus]: dir, [O.paymentMode]: dir },
    orderStatus: { [O.orderStatus]: dir },
    inventory: { "inventory.status": dir },
  };

  return {
    sort: { ...fieldMap[sortBy], ...tieBreak },
    isQtySort: false,
    isDisplayOrderSort: false,
    useCollation: TEXT_SORT_KEYS.has(sortBy),
  };
}
