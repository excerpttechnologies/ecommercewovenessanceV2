import { Schema, type Connection } from "mongoose";
import { ERP_COLLECTIONS, ORDER_FIELDS as O, ORDER_ITEM_FIELDS as I } from "@/lib/erp-mapping";
import { defineFromMapping, getModel, type AnyDoc } from "../_util";
import { AddressSchema } from "./customer.model";

/**
 * Web orders — WEBSITE-OWNED (WEB_DB_NAME) but ERP-shaped for future write-back.
 */
export const OrderItemSchema = new Schema(
  defineFromMapping({
    [I.productId]: Schema.Types.Mixed,
    [I.sku]: { type: String, required: true },
    [I.name]: String,
    [I.image]: String,
    [I.qty]: { type: Number, required: true, min: 0.01 },
    [I.rate]: { type: Number, required: true },
    [I.discount]: { type: Number, default: 0 },
    [I.gst]: { type: Number, default: 0 },
    [I.amount]: { type: Number, required: true },
  }),
  { _id: false, strict: false },
);

/** Shiprocket fulfilment data nested on the existing order (website-owned, migration-safe). */
export const OrderShippingSchema = new Schema(
  {
    status: { type: String, default: "not_created", index: true },
    provider: String,
    /** India Post (manual) shipment details typed in by staff. */
    manual: Schema.Types.Mixed,
    quotedCharge: Number,
    baseCharge: Number,
    codAvailable: Boolean,
    courierId: Schema.Types.Mixed,
    courierName: String,
    etaDays: Number,
    estimatedDelivery: String,
    trackingUrl: String,
    trackingStatus: String,
    trackingUpdatedAt: String,
    trackingEvents: { type: [Schema.Types.Mixed], default: [] },
    couriers: { type: [Schema.Types.Mixed], default: [] },
    package: { weight: Number, length: Number, breadth: Number, height: Number },
    shiprocketOrderId: { type: Number, index: true },
    shiprocketShipmentId: { type: Number, index: true },
    awbNo: { type: String, index: true },
    pickupRequested: Boolean,
    pickupScheduledDate: String,
    labelUrl: String,
    manifestUrl: String,
    invoiceUrl: String,
    lastError: { code: String, message: String, at: String },
    returnOrderId: Number,
    returnShipmentId: Number,
    returnAwb: String,
    returnStatus: String,
    returnRequestedAt: String,
    returnDeliveredAt: String,
    rtoInitiatedAt: String,
    rtoDeliveredAt: String,
    cancelledAt: String,
    events: { type: [String], default: [] },
    updatedAt: String,
  },
  { _id: false, strict: false },
);

/** Stock-processing state for a website order (see lib/inventory/order-inventory.ts). */
export const OrderInventorySchema = new Schema(
  {
    status: { type: String, default: "Pending", index: true },
    trigger: String,
    requestedBy: String,
    processKey: String,
    processingKey: String,
    processingAt: Date,
    claimedAt: Date,
    attempts: { type: Number, default: 0 },
    lastError: String,
    failedAt: Date,
    processedAt: Date,
    deductedAt: Date,
    restoredAt: Date,
    restoredBy: String,
    updatedAt: Date,
    // Barcode allocations per order line; shape is defined in src/domain/types.ts.
    lines: { type: [Schema.Types.Mixed], default: [] },
  },
  { _id: false, strict: false },
);

export const OrderSchema = new Schema(
  {
    ...defineFromMapping({
      [O.orderNo]: { type: String, required: true, unique: true, index: true },
      [O.customerId]: { type: Schema.Types.Mixed, index: true },
      [O.items]: [OrderItemSchema],
      [O.subTotal]: Number,
      [O.discountTotal]: { type: Number, default: 0 },
      [O.gstTotal]: { type: Number, default: 0 },
      [O.shippingCharge]: { type: Number, default: 0 },
      [O.netAmount]: Number,
      [O.paymentMode]: { type: String, default: "COD" },
      [O.paymentStatus]: { type: String, default: "Pending", index: true },
      [O.orderStatus]: { type: String, default: "Placed", index: true },
      [O.shippingAddress]: AddressSchema,
      [O.awbNo]: { type: String, index: true },
      [O.storeId]: Schema.Types.Mixed,
      [O.couponCode]: String,
      paymentGatewayOrderId: { type: String, unique: true, sparse: true },
      paymentTransactionId: { type: String, unique: true, sparse: true },
      [O.createdAt]: { type: Date, default: Date.now, index: true },
    }),
    // website-only audit trail (not ERP fields)
    statusHistory: [{ status: String, note: String, by: String, at: { type: Date, default: Date.now } }],
    internalNotes: [{ note: String, by: String, at: { type: Date, default: Date.now } }],
    // legacy top-level Shiprocket fields kept for compatibility; the nested `shipping`
    // object is the source of truth for new code.
    courierName: String,
    shiprocketOrderId: { type: Number, index: true },
    shiprocketShipmentId: { type: Number, index: true },
    shiprocketLock: Date,
    shipping: OrderShippingSchema,
    inventory: OrderInventorySchema,
    erpInvoiceNo: { type: String, index: true },
    erpInvoiceId: { type: String, index: true },
    erpCustomerId: String,
    erpInvoiceSync: {
      status: String,
      syncedAt: Date,
      failedAt: Date,
      lastError: String,
      lockKey: String,
      lockedAt: Date,
    },
  },
  { collection: ERP_COLLECTIONS.orders, strict: false, versionKey: false },
);

export const OrderModel = (conn: Connection) => getModel<AnyDoc>(conn, "Order", OrderSchema);
