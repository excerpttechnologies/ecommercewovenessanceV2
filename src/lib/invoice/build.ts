import { getWebConnection } from "@/lib/db";
import { businessInfo } from "@/lib/business";
import { mapOrder } from "@/lib/erp-mapping";
import { InvoiceModel, InvoiceSequenceModel } from "@/models/web/invoice.model";
import { OrderModel } from "@/models/erp/order.model";
import { CustomerModel } from "@/models/erp/customer.model";
import { getBarcodeLabels, getErpOrders, getSite } from "@/repositories";
import type { AnyDoc } from "@/models/_util";
import type { Address, BarcodeProduct } from "@/domain/types";
import {
  ERP_DEFAULT_GST_RATE,
  financialYear,
  formatInvoiceNo,
  isIntraState,
  round2,
  taxBreakdown,
  type TaxGroup,
} from "./calculate";

/** Bumped when the snapshot shape changes, so old invoices stay readable. */
export const INVOICE_SNAPSHOT_VERSION = 1;

export interface InvoiceItemSnapshot {
  name: string;
  itemCode: string | null;
  barcodes: { barcode: string; qty: number }[];
  hsnCode: string | null;
  qty: number;
  unit: string | null;
  rate: number;
  gstPercent: number;
  amount: number;
  gstIncluded: number;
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
  items: InvoiceItemSnapshot[];
  totals: {
    subTotal: number;
    discountTotal: number;
    gstTotal: number;
    shippingCharge: number;
    netAmount: number;
    amountPaid: number;
    balanceDue: number;
  };
  tax: { intraState: boolean; groups: TaxGroup[] };
  payment: {
    status: string;
    mode: string;
    gateway: string | null;
    transactionId: string | null;
    amountReceived: number;
    paidAt: string | null;
  };
}

const WEBSITE = "www.wovenessence.in";
const INVOICE_LOGO = "/logo-woven-essence.png";

/** Store state from the configured business address (last "City, State PIN" segment). */
function stateFromAddress(address: string): string | null {
  const match = /,\s*([A-Za-z][A-Za-z .]+?)\s+\d{6}\s*$/.exec(address);
  return match ? match[1].trim() : null;
}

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
  const candidates = ["barcode", "customerBarcode", "customerCode", "code"];
  for (const key of candidates) {
    const value = customer[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/** Build the immutable billed snapshot for an order. Uses the web order first, then RetailERP. */
export async function buildInvoiceSnapshot(orderNo: string): Promise<Omit<InvoiceSnapshot, "invoiceNo" | "invoiceDate" | "status"> | null> {
  const conn = await getWebConnection();
  const doc = await OrderModel(conn).findOne({ orderNo }).lean<AnyDoc>();
  const order = doc ? mapOrder(doc) : await getErpOrders().getByOrderNo(orderNo).catch(() => null);
  if (!order) return null;

  const [settings, customerDoc] = await Promise.all([
    getSite().settings().catch(() => null),
    order.customerId
      ? CustomerModel(conn).findById(String(order.customerId)).lean<AnyDoc>().catch(() => null)
      : Promise.resolve(null),
  ]);

  const biz = settings ? businessInfo(settings) : null;
  const address = biz?.address ?? "";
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
  const labelFor = new Map(labels.map((l) => [l.barcode, l]));

  const items: InvoiceItemSnapshot[] = order.items.map((item, index) => {
    const codes = itemBarcodes[index];
    const label = codes.map((c) => labelFor.get(c.barcode)).find(Boolean) as BarcodeProduct | undefined;
    const gross = round2(item.amount || item.rate * item.qty);
    const gstPercent = label?.gstPercent && label.gstPercent > 0 ? label.gstPercent : ERP_DEFAULT_GST_RATE;
    return {
      name: item.name || label?.printDescription || label?.name || "Item",
      itemCode: label?.itemCode || item.sku || null,
      barcodes: codes,
      hsnCode: label?.hsnCode ?? null,
      qty: item.qty,
      unit: unitLabel(label, item.qty),
      rate: round2(item.rate),
      gstPercent,
      amount: gross,
      gstIncluded: round2(gross - gross / (1 + gstPercent / 100)),
    };
  });

  const intraState = isIntraState(businessState, order.shippingAddress.state);
  const amountPaid = order.paymentStatus === "Paid" || order.paymentStatus === "Refunded" ? round2(order.netAmount) : 0;
  const addresses = addressOf(customerDoc, order.shippingAddress);
  const paidAt =
    (doc?.paidAt instanceof Date ? doc.paidAt.toISOString() : typeof doc?.paidAt === "string" ? doc.paidAt : null) ?? null;

  return {
    version: INVOICE_SNAPSHOT_VERSION,
    orderNo: order.orderNo,
    orderDate: order.createdAt ?? null,
    business: {
      name: settings?.storeName || "Woven Essence",
      legalName: settings?.legalName || "Temple Fabrics",
      address,
      phone: biz?.phone ?? "",
      email: biz?.email ?? "hello@wovenessence.in",
      website: WEBSITE,
      gstin: (settings?.contact as { gstin?: string } | undefined)?.gstin?.trim() || null,
      state: businessState,
      logo: INVOICE_LOGO,
    },
    customer: {
      name: customerDoc?.customerName || order.shippingAddress.name || "",
      mobile: customerDoc?.mobile || order.shippingAddress.phone || "",
      email: customerDoc?.email || null,
      customerId: order.customerId ? String(order.customerId) : null,
      barcode: customerBarcode(customerDoc),
    },
    billingAddress: addresses.billing,
    shippingAddress: addresses.shipping,
    items,
    totals: {
      subTotal: round2(order.subTotal),
      discountTotal: round2(order.discountTotal),
      gstTotal: round2(order.gstTotal),
      shippingCharge: round2(order.shippingCharge),
      netAmount: round2(order.netAmount),
      amountPaid,
      balanceDue: round2(Math.max(0, order.netAmount - amountPaid)),
    },
    tax: {
      intraState,
      groups: taxBreakdown(
        items.map((i) => ({ amount: i.amount, gstPercent: i.gstPercent })),
        order.gstTotal,
        intraState,
      ),
    },
    payment: {
      status: order.paymentStatus,
      mode: order.paymentMode,
      gateway: gatewayName(order.paymentMode),
      transactionId: doc?.paymentTransactionId ? String(doc.paymentTransactionId) : null,
      amountReceived: amountPaid,
      paidAt,
    },
  };
}

/** Read the persisted invoice for an order, if one was already issued. */
export async function getInvoice(orderNo: string) {
  const conn = await getWebConnection();
  const doc = await InvoiceModel(conn).findOne({ orderNo }).lean<AnyDoc>();
  if (!doc) return null;
  return {
    invoiceNo: String(doc.invoiceNo),
    orderNo: String(doc.orderNo),
    status: String(doc.status ?? "Issued"),
    invoiceDate: new Date(doc.invoiceDate).toISOString(),
    issuedAt: doc.issuedAt ? new Date(doc.issuedAt).toISOString() : null,
    snapshot: doc.snapshot as InvoiceSnapshot,
  };
}

export type InvoiceRecord = NonNullable<Awaited<ReturnType<typeof getInvoice>>>;

async function nextSequence(fy: string): Promise<number> {
  const conn = await getWebConnection();
  const doc = await InvoiceSequenceModel(conn).findOneAndUpdate(
    { _id: fy },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  return Number(doc?.seq) || 1;
}

/**
 * Issue the invoice for an order. Idempotent: an existing invoice is returned unchanged, so
 * repeated clicks never consume a number. Concurrent requests are settled by the unique
 * `orderNo` / `invoiceNo` indexes.
 */
export async function issueInvoice(orderNo: string, issuedBy?: string): Promise<{ invoice: InvoiceRecord; created: boolean }> {
  const existing = await getInvoice(orderNo);
  if (existing) return { invoice: existing, created: false };

  const snapshot = await buildInvoiceSnapshot(orderNo);
  if (!snapshot) throw Object.assign(new Error("Order not found"), { status: 404, code: "NOT_FOUND" });

  const conn = await getWebConnection();
  const Invoice = InvoiceModel(conn);

  for (let attempt = 0; attempt < 5; attempt++) {
    const now = new Date();
    const fy = financialYear(now);
    const seq = await nextSequence(fy);
    const invoiceNo = formatInvoiceNo(fy, seq);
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
        // The same order was invoiced by a concurrent request: return that invoice.
        const raced = await getInvoice(orderNo);
        if (raced) return { invoice: raced, created: false };
        continue; // duplicate invoiceNo: take the next number
      }
      throw error;
    }
  }
  throw Object.assign(new Error("Could not allocate an invoice number. Please try again."), { status: 503, code: "INVOICE_SEQUENCE" });
}
