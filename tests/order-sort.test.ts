import { describe, expect, it } from "vitest";
import type { Order } from "@/domain/types";
import { parseOrderSort, sortSummarisedOrders } from "@/lib/order-sort";
import { orderMongoSort } from "@/lib/order-sort-mongo";
import { summariseOrder, type OrderSummary } from "@/lib/order-summary";

function makeOrder(overrides: Partial<Order> & { orderNo: string }): Order & { summary: OrderSummary } {
  const base: Order = {
    id: overrides.orderNo,
    customerId: "cust-1",
    items: [{ sku: "S1", rate: 500, qty: 1, discount: 0, gst: 23.81, amount: 500 }],
    subTotal: 500,
    discountTotal: 0,
    gstTotal: 23.81,
    shippingCharge: 0,
    netAmount: 500,
    paymentMode: "RAZORPAY",
    paymentStatus: "Paid",
    orderStatus: "Placed",
    shippingAddress: {
      name: "Buyer",
      phone: "9999999999",
      line1: "Street",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560011",
      country: "India",
    },
    inventory: { status: "Deducted" },
    shipping: { status: "not_created", trackingEvents: [], events: [] },
    createdAt: "2026-12-16T10:00:00.000Z",
    ...overrides,
  };
  return { ...base, summary: summariseOrder(base) };
}

describe("parseOrderSort", () => {
  it("defaults to createdAt desc for empty or unknown sort keys", () => {
    expect(parseOrderSort(null, null)).toEqual({ sortBy: "createdAt", sortDir: "desc" });
    expect(parseOrderSort("unknownCol", "asc")).toEqual({ sortBy: "createdAt", sortDir: "asc" });
  });

  it("parses valid column keys and defaults createdAt to desc and others to asc", () => {
    expect(parseOrderSort("subTotal", null)).toEqual({ sortBy: "subTotal", sortDir: "asc" });
    expect(parseOrderSort("shippingCharge", "desc")).toEqual({ sortBy: "shippingCharge", sortDir: "desc" });
    expect(parseOrderSort("createdAt", null)).toEqual({ sortBy: "createdAt", sortDir: "desc" });
  });
});

describe("orderMongoSort", () => {
  it("maps qty and orderNo to aggregation sorts, text columns to EN collation, and amounts directly", () => {
    expect(orderMongoSort("qty", "desc")).toEqual({
      sort: { _sortQty: -1, createdAt: -1, _id: -1 },
      isQtySort: true,
      isDisplayOrderSort: false,
      useCollation: false,
    });
    expect(orderMongoSort("orderNo", "asc")).toEqual({
      sort: { _sortOrderNo: 1, createdAt: -1, _id: -1 },
      isQtySort: false,
      isDisplayOrderSort: true,
      useCollation: true,
    });
    expect(orderMongoSort("customer", "asc")).toEqual({
      sort: { "shippingAddress.name": 1, createdAt: -1, _id: -1 },
      isQtySort: false,
      isDisplayOrderSort: false,
      useCollation: true,
    });
    expect(orderMongoSort("subTotal", "desc")).toEqual({
      sort: { subTotal: -1, createdAt: -1, _id: -1 },
      isQtySort: false,
      isDisplayOrderSort: false,
      useCollation: false,
    });
    expect(orderMongoSort("shippingCharge", "asc")).toEqual({
      sort: { shippingCharge: 1, createdAt: -1, _id: -1 },
      isQtySort: false,
      isDisplayOrderSort: false,
      useCollation: false,
    });
  });
});

describe("sortSummarisedOrders", () => {
  const sample = [
    makeOrder({
      orderNo: "WE-0001",
      erpInvoiceNo: "WE/26/01000",
      createdAt: "2026-12-14T10:00:00.000Z",
      shippingAddress: { name: "Indu", phone: "1", line1: "a", city: "Bengaluru", state: "KA", pincode: "560001", country: "India" },
      items: [{ sku: "A", rate: 490, qty: 1.5, discount: 0, gst: 35, amount: 735 }],
      subTotal: 735,
      shippingCharge: 108,
      netAmount: 843,
      paymentStatus: "Paid",
      orderStatus: "Packed",
      inventory: { status: "Deducted" },
    }),
    makeOrder({
      orderNo: "WE-0003",
      createdAt: "2026-12-16T10:00:00.000Z",
      shippingAddress: { name: "Aarathi", phone: "2", line1: "b", city: "Chennai", state: "TN", pincode: "600001", country: "India" },
      items: [{ sku: "B", rate: 500, qty: 3, discount: 0, gst: 71.43, amount: 1500 }],
      subTotal: 1500,
      shippingCharge: 175,
      netAmount: 1675,
      paymentStatus: "Failed",
      orderStatus: "Cancelled",
      inventory: { status: "Restored" },
    }),
    makeOrder({
      orderNo: "WE-0002",
      erpInvoiceNo: "WE/26/01001",
      createdAt: "2026-12-15T10:00:00.000Z",
      shippingAddress: { name: "Divya", phone: "3", line1: "c", city: "Madurai", state: "TN", pincode: "625001", country: "India" },
      items: [{ sku: "C", rate: 640, qty: 1, discount: 0, gst: 30.48, amount: 640 }],
      subTotal: 640,
      shippingCharge: 0,
      netAmount: 640,
      paymentStatus: "Paid",
      orderStatus: "Delivered",
      inventory: { status: "Deducted" },
    }),
  ];

  it("sorts by retail selling price (subTotal), shippingCharge, qty, total, and customer", () => {
    expect(sortSummarisedOrders(sample, "subTotal", "desc").map((o) => o.orderNo)).toEqual([
      "WE-0003",
      "WE-0001",
      "WE-0002",
    ]);
    expect(sortSummarisedOrders(sample, "shippingCharge", "asc").map((o) => o.orderNo)).toEqual([
      "WE-0002",
      "WE-0001",
      "WE-0003",
    ]);
    expect(sortSummarisedOrders(sample, "qty", "desc").map((o) => o.orderNo)).toEqual([
      "WE-0003",
      "WE-0001",
      "WE-0002",
    ]);
    expect(sortSummarisedOrders(sample, "netAmount", "asc").map((o) => o.orderNo)).toEqual([
      "WE-0002",
      "WE-0001",
      "WE-0003",
    ]);
    expect(sortSummarisedOrders(sample, "customer", "asc").map((o) => o.orderNo)).toEqual([
      "WE-0003",
      "WE-0002",
      "WE-0001",
    ]);
    expect(sortSummarisedOrders(sample, "orderNo", "desc").map((o) => o.erpInvoiceNo || "Not billed")).toEqual([
      "WE/26/01001",
      "WE/26/01000",
      "Not billed",
    ]);
  });
});
