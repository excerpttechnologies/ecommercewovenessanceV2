import { getWebConnection } from "@/lib/db";
import {
  businessInfo,
  DEFAULT_BUSINESS_ADDRESS,
  DEFAULT_BUSINESS_EMAIL,
  DEFAULT_BUSINESS_PHONE,
} from "@/lib/business";
import { mapOrder } from "@/lib/erp-mapping";
import { orderLookupFilter } from "@/lib/order-ref";
import { isShiprocketActive } from "@/lib/shipping-settings";
import { summariseOrder } from "@/lib/order-summary";
import { InvoiceModel, InvoiceSequenceModel } from "@/models/web/invoice.model";
import { OrderModel } from "@/models/erp/order.model";
import { CustomerModel } from "@/models/erp/customer.model";
import { getBarcodeLabels, getErpOrders, getSite } from "@/repositories";
import type { AnyDoc } from "@/models/_util";
import type { Address, BarcodeProduct, Order } from "@/domain/types";
import {
  ERP_DEFAULT_GST_RATE,
  INVOICE_PREFIX,
  SHIPPING_GST_RATE,
  formatInvoiceNo,
  formatShippingInvoiceNo,
  invoiceYearCode,
  isIntraState,
  lineTax,
  normalizeGstPercent,
  round2,
  stateCode,
  stateFromAddress,
  taxBreakdown,
  type TaxGroup,
} from "./calculate";

/** Bumped when the snapshot shape changes, so old invoices stay readable. */
export const INVOICE_SNAPSHOT_VERSION = 5;

export interface InvoiceItemSnapshot {
  name: string;
  itemCode: string | null;
  barcodes: { barcode: string; qty: number }[];
  hsnCode: string | null;
  mrp: number | null;
  qty: number;
  unit: string | null;
  rate: number;
  grossAmount: number;
  discount: number;
  gstPercent: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
}

export interface InvoiceSnapshot {
  version: number;
  invoiceNo: string;
  invoiceDate: string;
  status: string;
  orderNo: string;
  orderDate: string | null;
  business: {
    name: string;
    legalName: string;
    address: string;
    phone: string;
    email: string;
    website: string;
    gstin: string | null;
    state: string | null;
    stateCode: string | null;
    logo: string;
  };
  customer: {
    name: string;
    mobile: string;
    email: string | null;
    customerId: string | null;
    barcode: string | null;
  };
  billingAddress: Address | null;
  shippingAddress: Address | null;
  placeOfSupply: string | null;
  shipment: { shipmentNo: string | null; awbNo: string | null; courierName: string | null };
  items: InvoiceItemSnapshot[];
  totals: {
    subTotal: number;
    lineDiscount: number;
    billDiscount: number;
    discountTotal: number;
    taxableValue: number;
    gstTotal: number;
    cgst: number;
    sgst: number;
    igst: number;
    shippingCharge: number;
    roundOff: number;
    netAmount: number;
    amountPaid: number;
    balanceDue: number;
    codCollect: number;
  };
  tax: { intraState: boolean; groups: TaxGroup[] };
  payment: {
    status: string;
    mode: string;
    kind: "PREPAID" | "COD" | "PARTIAL";
    gateway: string | null;
    transactionId: string | null;
    amountReceived: number;
    paidAt: string | null;
  };
}

/** Data for the parcel shipping invoice. Derived from the live order, never numbered. */
export interface ShippingInvoiceData {
  shippingRef: string;
  generatedAt: string;
  orderNo: string;
  orderDate: string | null;
  paymentStatus: string;
  business: InvoiceSnapshot["business"];
  customer: { name: string; mobile: string };
  deliveryAddress: Address | null;
  shipment: {
    salesOrderNo: string;
    shipmentNo: string | null;
    courierName: string | null;
    awbNo: string | null;
    trackingId: string | null;
    handoverTo: string | null;
    origin: string | null;
    destination: string | null;
    pickupRequested: boolean;
    pickup: { city: string | null; state: string | null; pincode: string | null } | null;
    package: { weight: number | null; length: number | null; breadth: number | null; height: number | null } | null;
    routingCode: string | null;
    rtoRoutingCode: string | null;
  };
  payment: {
    type: "COD" | "PREPAID" | "PARTIAL";
    codCollect: number;
    prepaid: number;
    declaredValue: number;
  };
  shippingCharge: number;
  items: {
    name: string;
    itemCode: string | null;
    barcode: string | null;
    qty: number;
    unit: string | null;
    declaredValue: number;
  }[];
}

const WEBSITE = "www.wovenessence.in";
const INVOICE_LOGO = "/logo-woven-essence.png";
const DEFAULT_SELLER_GSTIN = "29AANFT6295P1ZW";
const DEFAULT_SELLER_STATE = "Karnataka";

function gatewayName(mode: string): string | null {
  switch (mode.toUpperCase()) {
    case "RAZORPAY":
      return "Razorpay";
    case "UPI":
      return "UPI";
    case "CARD":
      return "Card";
    default:
      return null;
  }
}

function unitLabel(label: BarcodeProduct | undefined, qty: number): string | null {
  const raw = (label?.uom || label?.uomType || "").trim();
  if (!raw) return qty % 1 === 0 ? "Pcs" : "Mtrs";
  const t = raw.toUpperCase();
  if (/^MTR|METER|METRE/.test(t)) return "Mtrs";
  if (/^PC|PIECE|NO|EA|EACH|UNIT/.test(t)) return "Pcs";
  return raw;
}

function invoiceShipmentFromOrder(order: {
  shipping?: Order["shipping"] | AnyDoc | null;
  awbNo?: string | null;
  courierName?: string | null;
}): InvoiceSnapshot["shipment"] {
  const ship = (order.shipping ?? {}) as NonNullable<Order["shipping"]>;
  const isIndiaPost = ship.provider === "india_post";
  const shipmentNo = isIndiaPost
    ? null
    : ship.shiprocketShipmentId != null
      ? String(ship.shiprocketShipmentId)
      : ship.shiprocketOrderId != null
        ? String(ship.shiprocketOrderId)
        : null;
  return {
    shipmentNo,
    awbNo: ship.awbNo ?? order.awbNo ?? null,
    courierName: ship.courierName ?? order.courierName ?? null,
  };
}

function addressOf(customer: AnyDoc | null, orderAddress: Address): { billing: Address; shipping: Address } {
  const shipping = orderAddress;
  const list: Address[] = Array.isArray(customer?.addresses) ? (customer!.addresses as Address[]) : [];
  const billing =
    list.find((a) => a.pincode === shipping.pincode && (a.line1 ?? "") === (shipping.line1 ?? "")) ??
    list.find((a) => a.isDefault) ??
    shipping;
  return { billing, shipping };
}

function customerBarcode(customer: AnyDoc | null): string | null {
  if (!customer) return null;
  for (const key of ["barcode", "customerBarcode", "customerCode", "code"]) {
    const value = customer[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

interface OrderContext {
  doc: AnyDoc | null;
  order: Order;
  settings: Awaited<ReturnType<ReturnType<typeof getSite>["settings"]>> | null;
  customerDoc: AnyDoc | null;
  address: string;
  businessState: string | null;
  itemBarcodes: { barcode: string; qty: number }[][];
  labelFor: Map<string, BarcodeProduct>;
}

/** Load one order with the website record, settings and ERP barcode labels it needs. */
async function loadOrderContext(orderNo: string): Promise<OrderContext | null> {
  const conn = await getWebConnection();
  const doc = await OrderModel(conn).findOne(orderLookupFilter(orderNo)).lean<AnyDoc>();
  const order = doc ? mapOrder(doc) : await getErpOrders().getByOrderNo(orderNo).catch(() => null);
  if (!order) return null;

  const [settings, customerDoc] = await Promise.all([
    getSite().settings().catch(() => null),
    order.customerId
      ? CustomerModel(conn).findById(String(order.customerId)).lean<AnyDoc>().catch(() => null)
      : Promise.resolve(null),
  ]);

  const biz = settings ? businessInfo(settings) : null;
  const address = biz?.address || DEFAULT_BUSINESS_ADDRESS;
  const businessState = stateFromAddress(address);

  // Actual barcodes come from the stock allocations recorded when the order was placed.
  const inventoryLines = Array.isArray(doc?.inventory?.lines) ? (doc!.inventory.lines as AnyDoc[]) : [];
  const itemBarcodes = order.items.map((item, index) => {
    const line = inventoryLines.find((l) => Number(l.index) === index) ?? inventoryLines[index];
    const allocations = Array.isArray(line?.allocations) ? (line!.allocations as AnyDoc[]) : [];
    const fromAllocations = allocations
      .map((a) => ({ barcode: String(a.barcode ?? "").trim(), qty: Number(a.qty) || 0 }))
      .filter((a) => a.barcode);
    if (fromAllocations.length) return fromAllocations;
    // No allocation (older/ERP order): the website stores the barcode as the line SKU.
    const sku = String(item.sku ?? "").trim();
    return sku ? [{ barcode: sku, qty: item.qty }] : [];
  });

  const lookupBarcodes = [...new Set(itemBarcodes.flat().map((b) => b.barcode))];
  const labels = lookupBarcodes.length
    ? await getBarcodeLabels().getByBarcodes(lookupBarcodes).catch(() => [] as BarcodeProduct[])
    : [];

  return {
    doc,
    order,
    settings,
    customerDoc,
    address,
    businessState,
    itemBarcodes,
    labelFor: new Map(labels.map((l) => [l.barcode, l])),
  };
}

function businessBlock(ctx: OrderContext): InvoiceSnapshot["business"] {
  const biz = ctx.settings ? businessInfo(ctx.settings) : null;
  const gstin =
    (ctx.settings?.contact as { gstin?: string } | undefined)?.gstin?.trim() || DEFAULT_SELLER_GSTIN;
  const state = ctx.businessState || DEFAULT_SELLER_STATE;
  return {
    name: ctx.settings?.storeName || "Woven Essence",
    legalName: ctx.settings?.legalName || "Temple Fabrics",
    address: ctx.address,
    phone: biz?.phone || DEFAULT_BUSINESS_PHONE,
    email: biz?.email || DEFAULT_BUSINESS_EMAIL,
    website: WEBSITE,
    gstin,
    state,
    stateCode: stateCode(state) || gstin.slice(0, 2),
    logo: INVOICE_LOGO,
  };
}

function paidSoFar(doc: AnyDoc | null, fallback: number): number {
  if (!doc) return fallback;
  for (const key of ["amountPaid", "paidAmount", "advancePaid"]) {
    if (doc[key] != null) return Number(doc[key]) || 0;
  }
  if (doc.payment && typeof doc.payment === "object" && doc.payment.amount != null) {
    return Number(doc.payment.amount) || 0;
  }
  return fallback;
}

/** Build the immutable billed snapshot for an order. */
export async function buildInvoiceSnapshot(
  orderNo: string,
): Promise<Omit<InvoiceSnapshot, "invoiceNo" | "invoiceDate" | "status"> | null> {
  const ctx = await loadOrderContext(orderNo);
  if (!ctx) return null;
  const { order, doc, address } = ctx;

  const addresses = addressOf(ctx.customerDoc, order.shippingAddress);
  const placeOfSupply = order.shippingAddress.state || null;
  const intraState = isIntraState(ctx.businessState, placeOfSupply);
  const gstRates = new Map<string, number>();
  for (const [index, codes] of ctx.itemBarcodes.entries()) {
    for (const code of codes) {
      const label = ctx.labelFor.get(code.barcode);
      const sku = String(order.items[index]?.sku ?? "").trim();
      if (sku && label?.gstPercent != null) gstRates.set(sku, normalizeGstPercent(label.gstPercent));
    }
  }
  const summary = summariseOrder(order, { amountPaid: paidSoFar(doc, 0), gstRates });

  const shipment = invoiceShipmentFromOrder(order);

  // Bill-level discount is spread across the lines so the tax table reconciles with the amount paid.
  const itemAmountTotal =
    order.items.reduce(
      (sum, item) => sum + (Number(item.amount) || Number(item.rate) * Number(item.qty) || 0),
      0,
    ) || 1;
  const items: InvoiceItemSnapshot[] = order.items.map((item, index) => {
    const codes = ctx.itemBarcodes[index] ?? [];
    const label = codes.map((c) => ctx.labelFor.get(c.barcode)).find(Boolean) as BarcodeProduct | undefined;
    const gstPercent = normalizeGstPercent(label?.gstPercent ?? ERP_DEFAULT_GST_RATE);
    const gross = round2(Number(item.amount) || item.rate * item.qty);
    const share = round2((gross / itemAmountTotal) * summary.discountTotal);
    const net = round2(Math.max(0, gross - share));
    const tax = lineTax(net, gstPercent);
    const cgst = intraState ? round2(tax.gst / 2) : 0;
    return {
      name: item.name || label?.printDescription || label?.name || "Item",
      itemCode: label?.itemCode || item.sku || null,
      barcodes: codes,
      hsnCode: label?.hsnCode ?? null,
      mrp: null,
      qty: Number.isFinite(Number(item.qty)) ? Number(item.qty) : 0,
      unit: unitLabel(label, item.qty),
      rate: round2(item.rate),
      grossAmount: gross,
      discount: share,
      gstPercent,
      taxableValue: tax.taxable,
      cgst,
      sgst: intraState ? round2(tax.gst - cgst) : 0,
      igst: intraState ? 0 : tax.gst,
      totalAmount: net,
    };
  });

  const sum = (pick: (i: InvoiceItemSnapshot) => number) => round2(items.reduce((s, i) => s + pick(i), 0));
  // The tax table is computed from each line's actual GST rate, so it always reconciles with the
  // line totals. A stored total that disagrees would make the invoice internally inconsistent.
  const grossByRate = new Map<number, number>();
  for (const item of items) grossByRate.set(item.gstPercent, (grossByRate.get(item.gstPercent) ?? 0) + item.totalAmount);
  const productTaxLines = [...grossByRate.entries()].map(([gstPercent, amount]) => ({ amount, gstPercent }));
  // Shipping is charged GST-inclusive at a flat 18%, independent of product rates.
  const shippingTaxLines = summary.shippingCharge > 0
    ? [{ amount: round2(summary.shippingCharge), gstPercent: SHIPPING_GST_RATE }]
    : [];
  const shippingGst = shippingTaxLines.reduce(
    (total, line) => total + lineTax(line.amount, line.gstPercent).gst,
    0,
  );
  const groups = taxBreakdown(
    [...productTaxLines, ...shippingTaxLines],
    round2(summary.gstTotal + shippingGst),
    intraState,
  );
  const gstTotal = round2(groups.reduce((s, g) => s + g.gst, 0));

  const paidAt =
    (doc?.paidAt instanceof Date ? doc.paidAt.toISOString() : typeof doc?.paidAt === "string" ? doc.paidAt : null) ?? null;

  return {
    version: INVOICE_SNAPSHOT_VERSION,
    orderNo: order.orderNo,
    orderDate: order.createdAt ?? null,
    business: businessBlock(ctx),
    customer: {
      name: ctx.customerDoc?.customerName || order.shippingAddress.name || "",
      mobile: ctx.customerDoc?.mobile || order.shippingAddress.phone || "",
      email: ctx.customerDoc?.email || null,
      customerId: order.customerId ? String(order.customerId) : null,
      barcode: customerBarcode(ctx.customerDoc),
    },
    billingAddress: addresses.billing,
    shippingAddress: addresses.shipping,
    placeOfSupply,
    shipment,
    items,
    totals: {
      subTotal: summary.subTotal,
      lineDiscount: summary.lineDiscount,
      billDiscount: summary.billDiscount,
      discountTotal: summary.discountTotal,
      // Tax totals come from the tax table itself, so the two blocks always agree.
      taxableValue: round2(groups.reduce((s, g) => s + g.taxableValue, 0)),
      gstTotal,
      cgst: round2(groups.reduce((s, g) => s + g.cgst, 0)),
      sgst: round2(groups.reduce((s, g) => s + g.sgst, 0)),
      igst: round2(groups.reduce((s, g) => s + g.igst, 0)),
      shippingCharge: summary.shippingCharge,
      roundOff: round2(summary.netAmount - (sum((i) => i.totalAmount) + summary.shippingCharge)),
      netAmount: summary.netAmount,
      amountPaid: summary.amountPaid,
      balanceDue: summary.balanceDue,
      codCollect: summary.codCollect,
    },
    tax: { intraState, groups },
    payment: {
      status: order.paymentStatus,
      mode: order.paymentMode,
      kind: summary.paymentKind,
      gateway: gatewayName(order.paymentMode),
      transactionId: doc?.paymentTransactionId ? String(doc.paymentTransactionId) : null,
      amountReceived: summary.amountPaid,
      paidAt,
    },
  };
}

/** Pull a routing code off the raw Shiprocket shipping blob (keys vary between API versions). */
function routingText(ship: NonNullable<Order["shipping"]>, ...keys: string[]): string | null {
  const raw = ship as unknown as Record<string, unknown>;
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

/** Shipping invoice content, built from the live order and its Shiprocket shipment. */
export async function buildShippingInvoice(orderNo: string): Promise<ShippingInvoiceData | null> {
  const ctx = await loadOrderContext(orderNo);
  if (!ctx) return null;
  const { order, settings } = ctx;
  const summary = summariseOrder(order, { amountPaid: paidSoFar(ctx.doc, 0) });
  const ship = (order.shipping ?? {}) as NonNullable<Order["shipping"]>;
  const shipping = settings?.shipping;

  const business = businessBlock(ctx);
  const pickup = [shipping?.pickupCity, shipping?.pickupState, shipping?.pickupPincode].filter(Boolean).join(", ");
  const origin = pickup || business.address || null;
  const destination = [order.shippingAddress.city, order.shippingAddress.state, order.shippingAddress.pincode]
    .filter(Boolean)
    .join(", ");
  const declaredProductTotal = round2(Math.max(0, summary.netAmount - summary.shippingCharge));
  const itemGrossAmounts = order.items.map((item) => round2(Number(item.amount) || Number(item.rate) * Number(item.qty) || 0));
  const itemGrossTotal = itemGrossAmounts.reduce((total, amount) => total + amount, 0);
  let declaredAllocated = 0;
  const itemDeclaredValues = itemGrossAmounts.map((amount, index) => {
    const value = index === itemGrossAmounts.length - 1
      ? round2(declaredProductTotal - declaredAllocated)
      : itemGrossTotal > 0
        ? round2((declaredProductTotal * amount) / itemGrossTotal)
        : 0;
    declaredAllocated = round2(declaredAllocated + value);
    return value;
  });

  return {
    shippingRef: formatShippingInvoiceNo(order.orderNo),
    generatedAt: new Date().toISOString(),
    orderNo: order.orderNo,
    orderDate: order.createdAt ?? null,
    paymentStatus: order.paymentStatus || "Pending",
    business,
    customer: {
      name: order.shippingAddress.name || ctx.customerDoc?.customerName || "",
      mobile: order.shippingAddress.phone || ctx.customerDoc?.mobile || "",
    },
    deliveryAddress: order.shippingAddress,
    shipment: {
      salesOrderNo: order.orderNo,
      shipmentNo:
        ship.provider === "india_post"
          ? null
          : ship.shiprocketShipmentId != null
            ? String(ship.shiprocketShipmentId)
            : null,
      courierName: ship.courierName ?? order.courierName ?? (isShiprocketActive() ? "Shiprocket" : "India Post"),
      awbNo: ship.awbNo ?? order.awbNo ?? null,
      trackingId: ship.awbNo ?? order.awbNo ?? null,
      handoverTo: ship.provider === "india_post" || !isShiprocketActive() ? "India Post" : "Shiprocket",
      origin: origin || null,
      destination: destination || null,
      pickupRequested: ship.pickupRequested === true,
      pickup:
        shipping?.pickupCity || shipping?.pickupState || shipping?.pickupPincode
          ? {
              city: shipping?.pickupCity ?? null,
              state: shipping?.pickupState ?? null,
              pincode: shipping?.pickupPincode ?? null,
            }
          : null,
      package: ship.package
        ? {
            weight: ship.package.weight ?? null,
            length: ship.package.length ?? null,
            breadth: ship.package.breadth ?? null,
            height: ship.package.height ?? null,
          }
        : null,
      routingCode: routingText(ship, "routingCode", "routing_code"),
      rtoRoutingCode: routingText(ship, "rtoRoutingCode", "rto_routing_code", "rtoRoutingcode"),
    },
    payment: {
      type: summary.paymentKind,
      codCollect: summary.codCollect,
      prepaid: summary.amountPaid,
      declaredValue: summary.netAmount,
    },
    shippingCharge: summary.shippingCharge,
    items: order.items.map((item, index) => {
      const codes = ctx.itemBarcodes[index] ?? [];
      const label = codes.map((c) => ctx.labelFor.get(c.barcode)).find(Boolean) as BarcodeProduct | undefined;
      return {
        name: item.name || label?.printDescription || label?.name || "Item",
        itemCode: label?.itemCode || item.sku || null,
        barcode: codes[0]?.barcode ?? null,
        qty: Number.isFinite(Number(item.qty)) ? Number(item.qty) : 0,
        unit: unitLabel(label, item.qty),
        declaredValue: itemDeclaredValues[index] ?? 0,
      };
    }),
  };
}

/** Resolve canonical orderNo from an incoming URL/bill param (`WE-26-01019` or `WE-2026...`). */
async function resolveCanonicalOrder(orderRef: string): Promise<{ orderNo: string; erpInvoiceNo: string } | null> {
  const conn = await getWebConnection();
  const row = await OrderModel(conn).findOne(orderLookupFilter(orderRef)).select("orderNo erpInvoiceNo").lean<AnyDoc>();
  if (!row) return null;
  return {
    orderNo: String(row.orderNo),
    erpInvoiceNo: typeof row.erpInvoiceNo === "string" ? row.erpInvoiceNo.trim() : "",
  };
}

/** Read the persisted tax invoice for an order, if one was already issued. */
export async function getInvoice(orderRef: string) {
  const conn = await getWebConnection();
  const resolved = await resolveCanonicalOrder(orderRef);
  const canonicalOrderNo = resolved?.orderNo ?? orderRef;
  const doc = await InvoiceModel(conn)
    .findOne(resolved ? { orderNo: canonicalOrderNo } : { $or: [{ orderNo: orderRef }, { invoiceNo: orderRef }] })
    .lean<AnyDoc>();
  if (!doc) return null;
  const invoiceNo = String(doc.invoiceNo);
  const status = String(doc.status ?? "Issued");
  const invoiceDate = new Date(doc.invoiceDate).toISOString();
  let snapshot = doc.snapshot as InvoiceSnapshot;
  if (!snapshot || snapshot.version < INVOICE_SNAPSHOT_VERSION) {
    const refreshed = await buildInvoiceSnapshot(String(doc.orderNo));
    if (refreshed) {
      snapshot = { ...refreshed, invoiceNo, invoiceDate, status };
      await InvoiceModel(conn).updateOne({ _id: doc._id }, { $set: { snapshot } });
    }
  } else {
    const liveOrder = await OrderModel(conn)
      .findOne({ orderNo: String(doc.orderNo) })
      .select("shipping awbNo courierName")
      .lean<AnyDoc>();
    if (liveOrder) {
      const nextShipment = invoiceShipmentFromOrder({
        shipping: liveOrder.shipping,
        awbNo: typeof liveOrder.awbNo === "string" ? liveOrder.awbNo : null,
        courierName: typeof liveOrder.courierName === "string" ? liveOrder.courierName : null,
      });
      if (
        nextShipment.shipmentNo !== snapshot.shipment?.shipmentNo ||
        nextShipment.awbNo !== snapshot.shipment?.awbNo ||
        nextShipment.courierName !== snapshot.shipment?.courierName
      ) {
        snapshot = { ...snapshot, shipment: nextShipment };
        await InvoiceModel(conn)
          .updateOne({ _id: doc._id }, { $set: { "snapshot.shipment": nextShipment } })
          .catch(() => undefined);
      }
    }
  }
  return {
    invoiceNo,
    orderNo: String(doc.orderNo),
    status,
    invoiceDate,
    issuedAt: doc.issuedAt ? new Date(doc.issuedAt).toISOString() : null,
    snapshot,
  };
}

export type InvoiceRecord = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;

/**
 * Take the next number for this series. The counter is one shared document per prefix + year code,
 * incremented atomically, so two admins can never get the same number.
 */
async function nextSequence(series: string, yearCode: string): Promise<number> {
  const conn = await getWebConnection();
  const doc = await InvoiceSequenceModel(conn).findOneAndUpdate(
    { _id: series },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const seq = Number(doc?.seq) || 1;
  if (seq > 1) return seq;

  // First use of this series: continue after any number already issued in the same format.
  const pattern = new RegExp(`^${series.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`);
  const highest = await InvoiceModel(conn)
    .find({ invoiceNo: pattern })
    .sort({ invoiceNo: -1 })
    .limit(1)
    .lean<AnyDoc>();
  const existing = highest ? Number(String(highest.invoiceNo).split("/").pop()) : 0;
  if (existing > 1) {
    await InvoiceSequenceModel(conn).updateOne({ _id: series }, { $set: { seq: existing } });
    return existing;
  }
  void yearCode;
  return seq;
}

/**
 * Issue the tax invoice for an order. Idempotent: an existing invoice is returned unchanged, so
 * repeated clicks, reopening or printing never consume a number. The unique indexes settle
 * concurrent requests.
 */
export async function issueInvoice(orderRef: string, issuedBy?: string): Promise<{ invoice: InvoiceRecord; created: boolean }> {
  const resolved = await resolveCanonicalOrder(orderRef);
  const orderNo = resolved?.orderNo ?? orderRef;
  const existing = await getInvoice(orderNo);
  if (existing) return { invoice: existing, created: false };

  const snapshot = await buildInvoiceSnapshot(orderNo);
  if (!snapshot) throw Object.assign(new Error("Order not found"), { status: 404, code: "NOT_FOUND" });

  const conn = await getWebConnection();
  const Invoice = InvoiceModel(conn);
  const syncedBillNo = resolved?.erpInvoiceNo ?? "";

  for (let attempt = 0; attempt < 5; attempt++) {
    const now = new Date();
    const yearCode = invoiceYearCode(now);
    const series = `${INVOICE_PREFIX}/${yearCode}`;
    const seq = syncedBillNo ? 0 : await nextSequence(series, yearCode);
    const invoiceNo = syncedBillNo || formatInvoiceNo(yearCode, seq);
    try {
      const doc = await Invoice.create({
        invoiceNo,
        orderNo,
        status: "Issued",
        invoiceDate: now,
        issuedAt: now,
        issuedBy: issuedBy ?? null,
        snapshot: { ...snapshot, invoiceNo, invoiceDate: now.toISOString(), status: "Issued" },
      });
      return {
        invoice: {
          invoiceNo: String(doc.invoiceNo),
          orderNo: String(doc.orderNo),
          status: String(doc.status),
          invoiceDate: new Date(doc.invoiceDate).toISOString(),
          issuedAt: new Date(doc.issuedAt).toISOString(),
          snapshot: doc.snapshot as InvoiceSnapshot,
        },
        created: true,
      };
    } catch (error) {
      const code = (error as { code?: number }).code;
      if (code === 11000) {
        const raced = await getInvoice(orderNo);
        if (raced) {
          // Another request invoiced this order first. Give our unused number back so the
          // sequence has no gap; only when nobody has moved the counter past it.
          if (!syncedBillNo) {
            await InvoiceSequenceModel(conn)
              .updateOne({ _id: series, seq }, { $inc: { seq: -1 } })
              .catch(() => undefined);
          }
          return { invoice: raced, created: false };
        }
        if (syncedBillNo) break;
        continue; // duplicate invoiceNo: take the next number
      }
      throw error;
    }
  }
  throw Object.assign(new Error("Could not allocate an invoice number. Please try again."), { status: 503, code: "INVOICE_SEQUENCE" });
}
