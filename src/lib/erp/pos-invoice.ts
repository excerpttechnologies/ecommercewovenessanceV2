import { randomUUID } from "node:crypto";
import { getErpWriteConnection, getWebConnection, toObjectIdOrString } from "@/lib/db";
import { BARCODE_LABEL_FIELDS as B, ERP_BARCODE_COLLECTIONS, toNum, toStr } from "@/lib/erp-mapping";
import { escapeRegex } from "@/lib/utils";
import { CustomerModel } from "@/models/erp/customer.model";
import { OrderModel } from "@/models/erp/order.model";
import type { AnyDoc } from "@/models/_util";

type Db = NonNullable<Awaited<ReturnType<typeof getErpWriteConnection>>["db"]>;

/**
 * Paid Website Order → RetailERP `E-COM` Customer + `PosInvoice` (`WE/26/XXXXX`) Sync.
 *
 * Runs strictly on `ecommercewovenessanceV2`:
 *  1. Triggered ONLY after an order transitions to `Paid` (never on Failed/Cancelled/Pending).
 *  2. Matches or creates the buyer inside ERP's active contact collection (`contact` or split
 *     `customer`) under Contact Type `E-COM` so they appear at `/admin/contact/customer`.
 *  3. Reserves the next `WE/26/XXXXX` bill number using ERP's exact `docsetup` (`Ecomm Invoice`)
 *     + atomic `counter` algorithm (`lib/docnumber.js` + `models/Counter.js`).
 *  4. Inserts the `posinvoice` document under `TEMPLE FABRICS C2` (no counter by default)
 *     WITHOUT deducting `barcodeLabel` stock again (stock was already deducted once by
 *     `order-inventory.ts` with `ECOM_OUT`).
 */

const DEFAULT_BUSINESS_ID = "6a853cdefb266c4358beb548"; // TEMPLE FABRICS
const DEFAULT_LOCATION_ID = "6a8548c740f8ec449f69ce63"; // TEMPLE FABRICS C2
const DEFAULT_COUNTER_ID = ""; // Online C2 bills store counterId: null unless a C2 counter is configured
const DEFAULT_ECOM_TYPE_ID = "6b08300a00dc7189ef3e25c8"; // E-COM (TEMPLE FABRICS)
const LOCK_STALE_MS = 5 * 60 * 1000;

const round2 = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const round3 = (value: number) => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;

export interface ErpPosSyncResult {
  synced: boolean;
  skipped?: boolean;
  alreadySynced?: boolean;
  reason?: string;
  erpInvoiceId?: string;
  erpInvoiceNo?: string;
  erpCustomerId?: string;
}

/** Enabled by default whenever an ERP URI is configured; set `ERP_POS_SYNC_ENABLED=false` to pause. */
export function isErpPosSyncEnabled(): boolean {
  const flag = (process.env.ERP_POS_SYNC_ENABLED ?? "").trim().toLowerCase();
  if (["0", "false", "no", "off"].includes(flag)) return false;
  return Boolean(
    process.env.ERP_MONGODB_URI?.trim() ||
      process.env.ERP_MONGO_URI?.trim() ||
      process.env.MONGODB_URI?.trim() ||
      process.env.MONGO_URI?.trim(),
  );
}

/** Indian financial year in IST (`2026-2027` from April through March). */
export function erpFinancialYear(at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(at);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? at.getFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value ?? at.getMonth() + 1);
  return month >= 4 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

/** Midnight UTC for the IST calendar date — matches ERP `sell-pos/route.js` date storage. */
export function istBusinessDateMidnight(at: Date = new Date()): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(at);
  return new Date(`${ymd}T00:00:00.000Z`);
}

/** Normalize phone strings into last-10-digit Indian mobile when applicable (`models/contactSchema.js`). */
export function normalizeMobile10(raw?: string | null): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.length > 10 && digits.startsWith("91") ? digits.slice(-10) : digits.slice(-10);
}

/** Mirror ERP `lib/docnumber.js` token expansion (`[MMM]`, `[YY]`, `[YYYY]`, `[FYY]`, `[FYYYY]`). */
export function expandDocTokens(template: string, finYear: string, at: Date = new Date()): string {
  const fy = String(finYear || "");
  const [fyStart = "", fyEnd = ""] = fy.split("-");
  const istParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
  }).formatToParts(at);
  const mmm = istParts.find((p) => p.type === "month")?.value ?? at.toLocaleString("en", { month: "short" });
  const yyyy = istParts.find((p) => p.type === "year")?.value ?? String(at.getFullYear());

  return String(template || "")
    .replace(/\[MMM\]/g, mmm)
    .replace(/\[YYYY\]/g, yyyy)
    .replace(/\[YY\]/g, yyyy.slice(2))
    .replace(/\[FYYYY\]/g, fy)
    .replace(/\[FYY\]/g, fyStart && fyEnd ? `${fyStart.slice(2)}-${fyEnd.slice(2)}` : fy);
}

function periodKey(validity: string, finYear: string, at: Date): string {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(at);
  switch (validity) {
    case "Never":
      return "";
    case "Daily":
      return `${finYear || ""}:${ymd}`;
    case "Monthly":
      return `${finYear || ""}:${ymd.slice(0, 7)}`;
    case "Yearly":
    default:
      return "";
  }
}

export function buildCounterScopeAndKey(params: {
  validity?: string;
  prefix?: string;
  docType?: string;
  businessId: string;
  locationId: string;
  finYear: string;
  at?: Date;
}) {
  const at = params.at ?? new Date();
  const validity = params.validity || "Yearly";
  const prefix = params.prefix || "";
  const docType = params.docType || "POS";
  const period = periodKey(validity, params.finYear, at);
  const scope =
    validity === "Never"
      ? { businessId: params.businessId, locationId: params.locationId, finYear: "" }
      : { businessId: params.businessId, locationId: params.locationId, finYear: params.finYear };
  const name = `doc:${docType}:${prefix || "-"}${period ? `:${period}` : ""}`;
  const key = [name, scope.businessId || "-", scope.locationId || "-", scope.finYear || "-"].join("|");
  return { name, scope, key, validity };
}

function uomTypeFrom(uom?: string | null): "PC" | "MTR" {
  const text = String(uom ?? "").trim();
  if (/(^|[^a-z])(mtr|mts|meter|metre|meters|metres)([^a-z]|$)/i.test(text)) return "MTR";
  return "PC";
}

function inferPosDiscountAndRoundOff(
  items: Array<{ qty: number; rate: number; discountAmt: number; netAmount: number }>,
  discountTotal: number,
  shipping: number,
  targetNetAmount: number,
) {
  const lines = items.map((line) => ({ ...line }));
  const subtotal = round2(lines.reduce((s, l) => s + l.netAmount, 0));
  const discount = Math.max(0, round2(discountTotal));

  if (discount > 0 && subtotal > 0) {
    let applied = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const share =
        i === lines.length - 1
          ? round2(discount - applied)
          : round2((lines[i].netAmount / subtotal) * discount);
      const bounded = Math.min(lines[i].netAmount, Math.max(0, share));
      lines[i].discountAmt = bounded;
      lines[i].netAmount = round2(lines[i].netAmount - bounded);
      applied = round2(applied + bounded);
    }
  }

  const linesNet = round2(lines.reduce((s, l) => s + l.netAmount, 0));
  const totalAmount = round2(targetNetAmount);
  const roundOff = round2(totalAmount - (linesNet + round2(shipping)));
  return { lines, totalAmount, roundOff };
}

/** Pure builder for the `posinvoice` document shape (exported for unit tests). */
export function buildPosInvoicePayload(args: {
  order: AnyDoc;
  invoiceNo: string;
  businessId: string;
  locationId: string;
  counterId: string | null;
  finYear: string;
  customerDoc: AnyDoc;
  resolvedItems: Array<{
    itemId: unknown;
    barcodeNo: string;
    itemCode: string;
    name: string;
    description: string;
    hsn: string;
    gst: number;
    uom: string;
    uomType: "PC" | "MTR";
    groupName: string;
    batchType: string;
    qty: number;
    closing: number;
    rsp: number;
    rate: number;
    image: string;
    grcNo: string;
    netAmount: number;
  }>;
  at?: Date;
}) {
  const now = args.at ?? new Date();
  const paidDate = args.order.paidAt ? new Date(args.order.paidAt) : args.order.createdAt ? new Date(args.order.createdAt) : now;
  const shipping = round2(Number(args.order.shippingCharge) || 0);
  const discountTotal = round2(Number(args.order.discountTotal) || 0);
  const targetNet = round2(Number(args.order.netAmount) || 0);

  const rawLines = args.resolvedItems.map((it) => ({
    qty: it.qty,
    rate: it.rate,
    discountAmt: 0,
    netAmount: it.netAmount,
  }));

  const { lines: adjusted, totalAmount, roundOff } = inferPosDiscountAndRoundOff(
    rawLines,
    discountTotal,
    shipping,
    targetNet,
  );

  const txnId = toStr(args.order.paymentTransactionId) ?? "";
  const paymentRefNote = txnId
    ? `Order ${args.order.orderNo} | Razorpay ${txnId}`
    : `Order ${args.order.orderNo}`;
  const sellNote = [
    `Website Order: ${args.order.orderNo}`,
    txnId ? `Razorpay: ${txnId}` : "",
    args.order.couponCode ? `Coupon: ${args.order.couponCode}` : "",
  ]
    .filter(Boolean)
    .join(" | ");

  const c = args.customerDoc;
  const customerSnapshot = {
    _id: c._id,
    typeId: c.typeId ?? null,
    businessType: c.businessType || "Unregistered",
    gstNo: c.gstNo || "",
    businessName: c.businessName || "",
    shortName: c.shortName || "",
    prefix: c.prefix || "",
    firstName: c.firstName || "",
    middleName: c.middleName || "",
    lastName: c.lastName || "",
    dob: c.dob || "",
    gender: c.gender || "",
    billingAddressLine1: c.billingAddressLine1 || "",
    billingAddressLine2: c.billingAddressLine2 || "",
    billingCity: c.billingCity || "",
    billingState: c.billingState || "",
    billingCountry: c.billingCountry || "India",
    billingDistrict: c.billingDistrict || "",
    billingTaluk: c.billingTaluk || "",
    billingZipCode: c.billingZipCode || "",
    billingMobile: c.billingMobile || "",
    billingAlternateContactNumber: c.billingAlternateContactNumber || "",
    billingLandline: c.billingLandline || "",
    billingFax: c.billingFax || "",
    billingEmail: c.billingEmail || "",
    billingEmail2: c.billingEmail2 || "",
    billingWebsiteUrl: c.billingWebsiteUrl || "",
    additionalDetails: c.additionalDetails || "",
    contactId: c.contactId || "",
    scope: c.scope || "universal",
    locationIds: Array.isArray(c.locationIds) ? c.locationIds : [],
  };

  const items = args.resolvedItems.map((it, idx) => {
    const adj = adjusted[idx];
    const discPct = it.netAmount > 0 && adj.discountAmt > 0 ? round2((adj.discountAmt / it.netAmount) * 100) : 0;
    return {
      itemId: it.itemId ?? null,
      barcodeNo: it.barcodeNo,
      barcode: it.barcodeNo,
      code: it.itemCode,
      itemCode: it.itemCode,
      name: it.itemCode || it.name,
      itemName: it.itemCode || it.name,
      description: it.description,
      hsn: it.hsn,
      gst: it.gst,
      uom: it.uom,
      uomType: it.uomType,
      groupName: it.groupName,
      batchType: it.batchType,
      qty: it.qty,
      closing: it.closing,
      rsp: it.rsp,
      discountPct: discPct,
      image: it.image,
      grcNo: it.grcNo,
      salesPerson: null,
      isReturn: false,
      rate: it.rate,
      discountAmt: adj.discountAmt > 0 ? String(adj.discountAmt) : "",
      netAmount: adj.netAmount,
    };
  });

  return {
    businessId: toObjectIdOrString(args.businessId),
    locationId: toObjectIdOrString(args.locationId),
    finYear: args.finYear,
    date: istBusinessDateMidnight(paidDate),
    invoiceNo: args.invoiceNo,
    counterId: args.counterId ? toObjectIdOrString(args.counterId) : null,
    customerId: c._id,
    customerContact: c.billingMobile || "",
    customerSnapshot,
    exempted: "NO",
    billingType: "UPI/Card",
    paymentStatus: "Paid",
    /* Keep salesChannel within ERP's strict ['', 'instagram'] schema enum so ERP edits never fail validation. */
    salesChannel: "",
    shipping,
    roundOff,
    totalAmount,
    paid: totalAmount,
    sellDue: 0,
    payments: [
      { method: "Cash", amount: "", note: "", custom: false },
      { method: "UPI/Card", amount: String(totalAmount), note: paymentRefNote, custom: false },
      { method: "Bank Deposit", amount: "", note: "", custom: false },
    ],
    loyaltyPointsRedeemed: 0,
    loyaltyPointsEarned: 0,
    loyaltyAmount: 0,
    loyaltySchemeId: null,
    loyaltySchemeName: "",
    sellNote,
    staffNote: "ONLINE_E_COM",
    exchangeParentInvoiceId: null,
    exchangeParentInvoiceNo: "",
    exchangeReturnId: null,
    exchangeReturnNo: "",
    exchangeCreditAmount: 0,
    amendedAt: null,
    originalDate: null,
    originalTotalAmount: null,
    items,
    createdAt: paidDate,
    updatedAt: now,
  };
}

async function resolvePosScope(erpDb: Db) {
  const businessId = (process.env.ERP_POS_BUSINESS_ID || DEFAULT_BUSINESS_ID).trim();
  const locationId = (process.env.ERP_POS_LOCATION_ID || DEFAULT_LOCATION_ID).trim();
  const preferredCounterId = (process.env.ERP_POS_COUNTER_ID || DEFAULT_COUNTER_ID).trim();
  let counterId: string | null = null;

  const counters = erpDb.collection("poscounter");
  const counterDoc =
    (preferredCounterId ? await counters.findOne({ _id: toObjectIdOrString(preferredCounterId) as never }) : null) ||
    (await counters.findOne({
      locationId: toObjectIdOrString(locationId),
      businessId: toObjectIdOrString(businessId),
      status: { $ne: "Inactive" },
    })) ||
    (await counters.findOne({
      locationId: toObjectIdOrString(locationId),
      status: { $ne: "Inactive" },
    }));

  if (counterDoc?._id) counterId = String(counterDoc._id);
  return { businessId, locationId, counterId };
}

async function resolveEcomContactType(erpDb: Db, businessId: string) {
  const col = erpDb.collection("contacttype");
  const preferredId = (process.env.ERP_POS_CUSTOMER_TYPE_ID || DEFAULT_ECOM_TYPE_ID).trim();
  const bizFilter = {
    $or: [{ businessId: toObjectIdOrString(businessId) }, { businessId }],
  };

  let ct =
    (await col.findOne({ ...bizFilter, name: /^E-COM$/i, status: { $ne: "Inactive" } })) ||
    (preferredId ? await col.findOne({ _id: toObjectIdOrString(preferredId) as never }) : null) ||
    (await col.findOne({ name: /^E-?COM$/i, status: { $ne: "Inactive" } }));

  if (!ct) {
    const now = new Date();
    const doc = {
      businessId: toObjectIdOrString(businessId),
      locationId: null,
      finYear: "",
      name: "E-COM",
      contactType: "Customer",
      prefix: "e-com",
      status: "Active",
      colorLebel: "",
      description: "e-com",
      loyaltyPointsApplicable: false,
      createdAt: now,
      updatedAt: now,
    };
    const res = await col.insertOne(doc);
    ct = { _id: res.insertedId, ...doc };
  }
  return ct;
}

async function resolveContactCollection(erpDb: Db) {
  const storageMode = (process.env.ERP_CONTACT_STORAGE || "").trim().toLowerCase();
  if (storageMode === "split") return { col: erpDb.collection("customer"), split: true };
  if (storageMode === "legacy") return { col: erpDb.collection("contact"), split: false };

  const [customerCount, contactCount] = await Promise.all([
    erpDb.collection("customer").estimatedDocumentCount().catch(() => 0),
    erpDb.collection("contact").estimatedDocumentCount().catch(() => 0),
  ]);
  if (customerCount > 0 && contactCount === 0) {
    return { col: erpDb.collection("customer"), split: true };
  }
  return { col: erpDb.collection("contact"), split: false };
}

async function nextEcomContactId(erpDb: Db, prefix: string): Promise<string> {
  const rx = new RegExp(`^${escapeRegex(prefix)}(\\d+)$`, "i");
  const cols = [erpDb.collection("contact"), erpDb.collection("customer"), erpDb.collection("supplier"), erpDb.collection("agent")];
  let highest = 0;

  for (const col of cols) {
    const docs = await col
      .find({ contactId: { $regex: `^${escapeRegex(prefix)}\\d+$`, $options: "i" } }, { projection: { contactId: 1 } })
      .sort({ _id: -1 })
      .limit(200)
      .toArray()
      .catch(() => []);
    for (const d of docs) {
      const m = rx.exec(String(d.contactId || ""));
      if (m) highest = Math.max(highest, Number(m[1]) || 0);
    }
  }
  return `${prefix}${highest + 1}`;
}

async function findExistingEcomCustomer(
  col: ReturnType<Db["collection"]>,
  typeId: unknown,
  addr: AnyDoc,
): Promise<AnyDoc | null> {
  const rawPhone = toStr(addr.phone) ?? "";
  const normPhone = normalizeMobile10(rawPhone);
  const mobile = normPhone || rawPhone;
  const phoneCandidates = [...new Set([rawPhone, normPhone, mobile].filter(Boolean))];
  if (!phoneCandidates.length) return null;

  return col.findOne({
    contactKind: "Customer",
    $or: [{ typeId }, { typeId: String(typeId) }],
    $and: [
      {
        $or: [
          ...(normPhone ? [{ normalizedMobile: normPhone }] : []),
          { billingMobile: { $in: phoneCandidates } },
        ],
      },
    ],
  });
}

async function findOrCreateEcomCustomer(
  erpDb: Db,
  params: {
    businessId: string;
    order: AnyDoc;
    email?: string;
  },
): Promise<{ customer: AnyDoc; created: boolean }> {
  const addr = params.order.shippingAddress ?? {};
  const rawPhone = toStr(addr.phone) ?? "";
  const normPhone = normalizeMobile10(rawPhone);
  const mobile = normPhone || rawPhone;
  const ecomType = await resolveEcomContactType(erpDb, params.businessId);
  const typeId = ecomType._id;
  const prefix = toStr(ecomType.prefix) ?? "e-com";

  const { col } = await resolveContactCollection(erpDb);

  const existing = await findExistingEcomCustomer(col, typeId, addr);
  if (existing) {
    return { customer: existing, created: false };
  }

  const now = new Date();
  const contactId = await nextEcomContactId(erpDb, prefix);
  const fullName = (toStr(addr.name) ?? "Online Customer").trim();
  const newCustomer = {
    businessId: toObjectIdOrString(params.businessId),
    scope: "universal",
    locationIds: [],
    contactKind: "Customer",
    typeId,
    businessType: "Unregistered",
    gstNo: "",
    businessName: "",
    shortName: "",
    prefix: "",
    firstName: fullName,
    middleName: "",
    lastName: "",
    dob: "",
    gender: "",
    billingAddressLine1: toStr(addr.line1) ?? "",
    billingAddressLine2: toStr(addr.line2) ?? "",
    billingCity: toStr(addr.city) ?? "",
    billingState: toStr(addr.state) ?? "",
    billingCountry: toStr(addr.country) ?? "India",
    billingDistrict: "",
    billingTaluk: "",
    billingZipCode: toStr(addr.pincode) ?? "",
    billingMobile: mobile,
    normalizedMobile: normPhone,
    billingAlternateContactNumber: "",
    normalizedAltMobile: "",
    billingLandline: "",
    billingFax: "",
    billingEmail: params.email ?? "",
    billingEmail2: "",
    billingWebsiteUrl: "",
    sameAsBilling: true,
    shippingAddressLine1: toStr(addr.line1) ?? "",
    shippingAddressLine2: toStr(addr.line2) ?? "",
    shippingCity: toStr(addr.city) ?? "",
    shippingState: toStr(addr.state) ?? "",
    shippingCountry: toStr(addr.country) ?? "India",
    shippingDistrict: "",
    shippingZipCode: toStr(addr.pincode) ?? "",
    shippingMobile: mobile,
    priceList: "ON RSP",
    loyaltyPointsApplicable: "NO",
    loyaltyPointSchemeId: null,
    additionalDetails: `Website customer (${params.order.orderNo})`,
    contactId,
    status: "Active",
    createdAt: now,
    updatedAt: now,
  };

  const res = await col.insertOne(newCustomer);
  return { customer: { _id: res.insertedId, ...newCustomer }, created: true };
}

async function findActiveDocSetup(
  docSetupCol: ReturnType<Db["collection"]>,
  docType: string,
  bizOr: Record<string, unknown>[],
  locOr: Record<string, unknown>[],
  finYear: string,
) {
  return (
    (await docSetupCol.findOne({
      documentType: docType,
      $and: [{ $or: bizOr }, { $or: locOr }],
      finYear,
      status: { $ne: false },
    })) ||
    (await docSetupCol.findOne({
      documentType: docType,
      $and: [{ $or: bizOr }, { $or: locOr }],
      status: { $ne: false },
    })) ||
    (await docSetupCol.findOne({
      documentType: docType,
      $or: bizOr,
      finYear,
      status: { $ne: false },
    })) ||
    (await docSetupCol.findOne({
      documentType: docType,
      $or: bizOr,
      status: { $ne: false },
    }))
  );
}

export function formatDocNumber(prefix: string, seq: number, pad: number, suffix: string): string {
  return `${prefix}${String(seq).padStart(pad, "0")}${suffix}`;
}

async function resolveInvoiceNumberSpec(
  erpDb: Db,
  params: { businessId: string; locationId: string; finYear: string; at?: Date },
) {
  const at = params.at ?? new Date();
  const docSetupCol = erpDb.collection("docsetup");
  const counterCol = erpDb.collection("counter");
  const posCol = erpDb.collection("posinvoice");

  const bizOr = [
    { businessId: toObjectIdOrString(params.businessId) },
    { businessId: params.businessId },
    { companyId: toObjectIdOrString(params.businessId) },
    { companyId: params.businessId },
  ];
  const locOr = [{ locationId: toObjectIdOrString(params.locationId) }, { locationId: params.locationId }];

  const preferredDocType = (process.env.ERP_POS_DOC_TYPE || "").trim();
  const candidateTypes = preferredDocType ? [preferredDocType] : ["Ecomm Invoice", "POS"];

  let setup: AnyDoc | null = null;
  let matchedType = candidateTypes[candidateTypes.length - 1];
  for (const docType of candidateTypes) {
    setup = await findActiveDocSetup(docSetupCol, docType, bizOr, locOr, params.finYear);
    if (setup) {
      matchedType = String(setup.documentType || docType);
      break;
    }
  }

  const prefix = setup ? expandDocTokens(String(setup.prefix || ""), params.finYear, at) : "";
  const suffix = setup ? expandDocTokens(String(setup.suffix || ""), params.finYear, at) : "";
  const pad = Number(setup?.autoNumberLength) || 4;
  const start = Number(setup?.startFrom) || 1;
  const validity = String(setup?.validity || "Yearly");
  const counterLocationId = setup?.locationId ? String(setup.locationId) : params.locationId;

  const { key, scope } = buildCounterScopeAndKey({
    validity,
    prefix,
    docType: matchedType,
    businessId: params.businessId,
    locationId: counterLocationId,
    finYear: params.finYear,
    at,
  });

  const existingCounter = await counterCol.findOne({ key }, { projection: { _id: 1, seq: 1 } });
  let floor = Math.max(0, start - 1);
  if (existingCounter && Number.isFinite(Number(existingCounter.seq))) {
    floor = Math.max(floor, Number(existingCounter.seq));
  } else if (prefix) {
    const existingBills = await posCol
      .find(
        {
          invoiceNo: { $regex: `^${escapeRegex(prefix)}` },
          $or: [{ businessId: toObjectIdOrString(params.businessId) }, { businessId: params.businessId }],
        },
        { projection: { invoiceNo: 1 } },
      )
      .toArray();
    for (const bill of existingBills) {
      const tail = String(bill.invoiceNo ?? "").slice(prefix.length);
      const parsed = Number.parseInt(tail.match(/^\d+/)?.[0] ?? "", 10);
      if (!Number.isNaN(parsed)) floor = Math.max(floor, parsed);
    }
  }

  return { docType: matchedType, prefix, suffix, pad, key, scope, floor, hasCounter: Boolean(existingCounter) };
}

/** Read-only preview of the current invoice series and sequence floor (no DB writes). */
export async function previewInvoiceNumberPlan(
  erpDb: Db,
  params: { businessId?: string; locationId?: string; finYear?: string; at?: Date } = {},
) {
  const scopeIds = await resolvePosScope(erpDb);
  const at = params.at ?? new Date();
  return resolveInvoiceNumberSpec(erpDb, {
    businessId: params.businessId ?? scopeIds.businessId,
    locationId: params.locationId ?? scopeIds.locationId,
    finYear: params.finYear ?? erpFinancialYear(at),
    at,
  });
}

/** Exact port of ERP `lib/docnumber.js` + `models/Counter.js`; prefers `Ecomm Invoice` (`WE/[YY]/`) before falling back to `POS`. */
export async function nextPosInvoiceNumber(
  erpDb: Db,
  params: { businessId: string; locationId: string; finYear: string; at?: Date },
): Promise<string> {
  const counterCol = erpDb.collection("counter");
  const spec = await resolveInvoiceNumberSpec(erpDb, params);
  const { prefix, suffix, pad, key, scope, floor, hasCounter } = spec;

  if (!hasCounter && floor > 0) {
    await counterCol.updateOne(
      { key },
      {
        $max: { seq: floor },
        $setOnInsert: {
          businessId: toObjectIdOrString(scope.businessId) as never,
          locationId: toObjectIdOrString(scope.locationId) as never,
          finYear: scope.finYear,
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );
  }

  const incremented = await counterCol.findOneAndUpdate(
    { key },
    {
      $inc: { seq: 1 },
      $setOnInsert: {
        businessId: toObjectIdOrString(scope.businessId) as never,
        locationId: toObjectIdOrString(scope.locationId) as never,
        finYear: scope.finYear,
        createdAt: new Date(),
      },
      $set: { updatedAt: new Date() },
    },
    { upsert: true, returnDocument: "after" },
  );

  const seq = Number(incremented?.seq ?? 1);
  return `${prefix}${String(seq).padStart(pad, "0")}${suffix}`;
}

function buildResolvedPosLine(params: {
  labelDoc: AnyDoc | null;
  oi: AnyDoc;
  barcodeNo: string;
  itemCode: string;
  uom: string;
  qty: number;
  closing: number;
  lineRate: number;
  netAmount: number;
}) {
  const { labelDoc, oi, barcodeNo, itemCode, uom, qty, closing, lineRate, netAmount } = params;
  const uomType = (String(labelDoc?.[B.uomType] || "").toUpperCase() === "MTR" ? "MTR" : uomTypeFrom(uom)) as
    | "PC"
    | "MTR";
  return {
    itemId: labelDoc?.itemId ?? null,
    barcodeNo,
    itemCode,
    name: String(labelDoc?.[B.itemName] || oi.productName || oi.sku || ""),
    description: String(labelDoc?.[B.printDescription] || labelDoc?.[B.description] || oi.productName || ""),
    hsn: String(labelDoc?.[B.hsnCode] || ""),
    gst: toNum(labelDoc?.[B.gstPercent], 5),
    uom,
    uomType,
    groupName: String(labelDoc?.groupName || ""),
    batchType: String(labelDoc?.batchType || "unique"),
    qty,
    closing,
    rsp: toNum(labelDoc?.[B.retailPrice], lineRate),
    rate: lineRate,
    image: String(oi.image || labelDoc?.[B.imageUrl] || ""),
    grcNo: String(labelDoc?.grcNo || ""),
    netAmount,
  };
}

async function resolvePosLineItems(erpDb: Db, order: AnyDoc) {
  const labelsCol = erpDb.collection(ERP_BARCODE_COLLECTIONS.labels);
  const invLines = Array.isArray(order.inventory?.lines) ? (order.inventory.lines as AnyDoc[]) : [];
  const orderItems = Array.isArray(order.items) ? (order.items as AnyDoc[]) : [];

  const resolved: Parameters<typeof buildPosInvoicePayload>[0]["resolvedItems"] = [];

  for (let i = 0; i < orderItems.length; i += 1) {
    const oi = orderItems[i];
    const lineRate = round2(Number(oi.rate) || 0);
    const lineQty = round3(Number(oi.qty) || 0);
    const invLine = invLines.find((l) => Number(l.index) === i) ?? invLines.find((l) => l.sku === oi.sku);
    const allocations = Array.isArray(invLine?.allocations) ? (invLine.allocations as AnyDoc[]) : [];

    if (allocations.length > 0) {
      let remainingAmount = round2(Number(oi.amount) || lineRate * lineQty);
      for (let j = 0; j < allocations.length; j += 1) {
        const alloc = allocations[j];
        const allocQty = round3(Number(alloc.qty) || 0);
        if (allocQty <= 0) continue;

        const labelDoc = alloc.barcodeLabelId
          ? await labelsCol.findOne({ _id: toObjectIdOrString(String(alloc.barcodeLabelId)) as never })
          : await labelsCol.findOne({ [B.barcode]: String(alloc.barcode || oi.sku) });

        const allocNet =
          j === allocations.length - 1 ? round2(remainingAmount) : round2(lineRate * allocQty);
        remainingAmount = round2(remainingAmount - allocNet);

        resolved.push(
          buildResolvedPosLine({
            labelDoc,
            oi,
            barcodeNo: String(alloc.barcode || labelDoc?.[B.barcode] || oi.sku || ""),
            itemCode: String(alloc.itemCode || labelDoc?.[B.itemCode] || oi.sku || ""),
            uom: String(alloc.uom || labelDoc?.[B.uom] || "PC"),
            qty: allocQty,
            closing: round3(alloc.availableStockAfter ?? alloc.onHand ?? toNum(labelDoc?.[B.qty], 0)),
            lineRate,
            netAmount: allocNet,
          }),
        );
      }
      continue;
    }

    const labelDoc = await labelsCol.findOne({
      $or: [{ [B.barcode]: String(oi.sku || "") }, { [B.itemCode]: String(oi.sku || "") }],
    });
    resolved.push(
      buildResolvedPosLine({
        labelDoc,
        oi,
        barcodeNo: String(labelDoc?.[B.barcode] || oi.sku || ""),
        itemCode: String(labelDoc?.[B.itemCode] || oi.sku || ""),
        uom: String(labelDoc?.[B.uom] || "PC"),
        qty: lineQty,
        closing: toNum(labelDoc?.[B.qty], 0),
        lineRate,
        netAmount: round2(Number(oi.amount) || lineRate * lineQty),
      }),
    );
  }

  return resolved;
}

/**
 * Sync one Paid website order (`WE-...`) to RetailERP:
 *  - Ensures customer exists under Contact Type `E-COM` (`grooretailerp1.contact`/`customer`)
 *  - Creates POS Invoice (`WE/26/XXXXX`) under `TEMPLE FABRICS C2` in `grooretailerp1.posinvoice`
 *  - Persists `erpInvoiceNo` + `erpInvoiceId` on `woven_essence_web.orders`
 */
export async function syncPaidOrderToErpPos(
  orderNo: string,
  options: { force?: boolean } = {},
): Promise<ErpPosSyncResult> {
  if (!isErpPosSyncEnabled()) {
    return { synced: false, skipped: true, reason: "ERP POS sync disabled or ERP URI missing" };
  }

  const webConn = await getWebConnection();
  const Orders = OrderModel(webConn);
  const existing = await Orders.findOne({ orderNo }).lean<AnyDoc>();
  if (!existing) {
    return { synced: false, skipped: true, reason: "Order not found" };
  }
  if (existing.paymentStatus !== "Paid") {
    return { synced: false, skipped: true, reason: `Payment status is ${existing.paymentStatus}` };
  }
  if (existing.erpInvoiceNo && existing.erpInvoiceId) {
    return {
      synced: false,
      skipped: true,
      alreadySynced: true,
      erpInvoiceNo: String(existing.erpInvoiceNo),
      erpInvoiceId: String(existing.erpInvoiceId),
      erpCustomerId: existing.erpCustomerId ? String(existing.erpCustomerId) : undefined,
    };
  }

  const now = new Date();
  const lockKey = randomUUID();
  const staleBefore = new Date(now.getTime() - LOCK_STALE_MS);

  const lockFilter: AnyDoc = {
    orderNo,
    paymentStatus: "Paid",
    $or: [{ erpInvoiceNo: { $exists: false } }, { erpInvoiceNo: null }, { erpInvoiceNo: "" }],
  };
  if (!options.force) {
    lockFilter.$and = [
      {
        $or: [
          { "erpInvoiceSync.lockedAt": { $exists: false } },
          { "erpInvoiceSync.lockedAt": null },
          { "erpInvoiceSync.lockedAt": { $lt: staleBefore } },
        ],
      },
    ];
  }

  const locked = await Orders.findOneAndUpdate(
    lockFilter,
    {
      $set: {
        "erpInvoiceSync.status": "Pending",
        "erpInvoiceSync.lockKey": lockKey,
        "erpInvoiceSync.lockedAt": now,
      },
    },
    { new: true },
  ).lean<AnyDoc>();

  if (!locked) {
    const fresh = await Orders.findOne({ orderNo }).lean<AnyDoc>();
    if (fresh?.erpInvoiceNo) {
      return {
        synced: false,
        skipped: true,
        alreadySynced: true,
        erpInvoiceNo: String(fresh.erpInvoiceNo),
        erpInvoiceId: fresh.erpInvoiceId ? String(fresh.erpInvoiceId) : undefined,
      };
    }
    return { synced: false, skipped: true, reason: "ERP POS sync already in progress" };
  }

  try {
    const erpConn = await getErpWriteConnection();
    const erpDb = erpConn.db;
    if (!erpDb) throw new Error("ERP database connection unavailable");

    const posCol = erpDb.collection("posinvoice");
    const existingPos = await posCol.findOne({
      sellNote: { $regex: `Website Order:\\s*${escapeRegex(orderNo)}(\\b|\\s|$)` },
    });
    if (existingPos) {
      await Orders.updateOne(
        { orderNo, "erpInvoiceSync.lockKey": lockKey },
        {
          $set: {
            erpInvoiceNo: String(existingPos.invoiceNo),
            erpInvoiceId: String(existingPos._id),
            erpCustomerId: existingPos.customerId ? String(existingPos.customerId) : undefined,
            erpInvoiceSync: {
              status: "Synced",
              syncedAt: existingPos.updatedAt ?? now,
              lastError: null,
              lockKey: null,
              lockedAt: null,
            },
          },
        },
      );
      return {
        synced: false,
        skipped: true,
        alreadySynced: true,
        erpInvoiceNo: String(existingPos.invoiceNo),
        erpInvoiceId: String(existingPos._id),
        erpCustomerId: existingPos.customerId ? String(existingPos.customerId) : undefined,
      };
    }

    const webCustomer = locked.customerId
      ? await CustomerModel(webConn)
          .findById(locked.customerId)
          .select("email")
          .lean<AnyDoc>()
          .catch(() => null)
      : null;

    const { businessId, locationId, counterId } = await resolvePosScope(erpDb);
    const paidAt = locked.paidAt ? new Date(locked.paidAt) : locked.createdAt ? new Date(locked.createdAt) : now;
    const finYear = erpFinancialYear(paidAt);

    const { customer: erpCustomer } = await findOrCreateEcomCustomer(erpDb, {
      businessId,
      order: locked,
      email: toStr(webCustomer?.email),
    });
    const resolvedItems = await resolvePosLineItems(erpDb, locked);
    const invoiceNo = await nextPosInvoiceNumber(erpDb, {
      businessId,
      locationId,
      finYear,
      at: paidAt,
    });

    const payload = buildPosInvoicePayload({
      order: locked,
      invoiceNo,
      businessId,
      locationId,
      counterId,
      finYear,
      customerDoc: erpCustomer,
      resolvedItems,
      at: now,
    });

    const insertRes = await posCol.insertOne(payload);
    const erpInvoiceId = String(insertRes.insertedId);
    const erpCustomerId = String(erpCustomer._id);

    await Orders.updateOne(
      { orderNo, "erpInvoiceSync.lockKey": lockKey },
      {
        $set: {
          erpInvoiceNo: invoiceNo,
          erpInvoiceId,
          erpCustomerId,
          erpInvoiceSync: {
            status: "Synced",
            syncedAt: new Date(),
            lastError: null,
            lockKey: null,
            lockedAt: null,
          },
        },
      },
    );

    return {
      synced: true,
      erpInvoiceNo: invoiceNo,
      erpInvoiceId,
      erpCustomerId,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await Orders.updateOne(
      { orderNo, "erpInvoiceSync.lockKey": lockKey },
      {
        $set: {
          erpInvoiceSync: {
            status: "Failed",
            failedAt: new Date(),
            lastError: message.slice(0, 500),
            lockKey: null,
            lockedAt: null,
          },
        },
      },
    ).catch(() => {});
    throw error;
  }
}

export interface ErpCustomerSyncResult {
  action: "matched" | "created" | "skipped";
  reason?: string;
  erpCustomerId?: string;
  contactId?: string;
  name?: string;
  phone?: string;
}

/**
 * Safe customer-only ERP sync for existing historical Paid orders:
 * matches or creates an `E-COM` customer in `grooretailerp1.contact` and stores
 * `erpCustomerId` on `woven_essence_web.orders` WITHOUT touching POS bills or stock.
 */
export async function syncPaidOrderCustomerToErp(
  orderNo: string,
  options: { apply?: boolean } = {},
): Promise<ErpCustomerSyncResult> {
  const apply = Boolean(options.apply);
  const webConn = await getWebConnection();
  const Orders = OrderModel(webConn);
  const order = await Orders.findOne({ orderNo }).lean<AnyDoc>();
  if (!order) return { action: "skipped", reason: "Order not found" };
  if (order.paymentStatus !== "Paid") {
    return { action: "skipped", reason: `Payment status is ${order.paymentStatus}` };
  }

  const erpConn = await getErpWriteConnection();
  const erpDb = erpConn.db;
  if (!erpDb) throw new Error("ERP database connection unavailable");

  const { businessId } = await resolvePosScope(erpDb);
  const addr = order.shippingAddress ?? {};
  const name = (toStr(addr.name) ?? "Online Customer").trim();
  const phone = normalizeMobile10(toStr(addr.phone)) || (toStr(addr.phone) ?? "");

  if (!apply) {
    const preferredId = (process.env.ERP_POS_CUSTOMER_TYPE_ID || DEFAULT_ECOM_TYPE_ID).trim();
    const ctCol = erpDb.collection("contacttype");
    const ecomType =
      (await ctCol.findOne({ name: /^E-COM$/i, status: { $ne: "Inactive" } })) ||
      (preferredId ? await ctCol.findOne({ _id: toObjectIdOrString(preferredId) as never }) : null);
    const { col } = await resolveContactCollection(erpDb);
    const existing = ecomType ? await findExistingEcomCustomer(col, ecomType._id, addr) : null;
    if (existing) {
      return {
        action: "matched",
        erpCustomerId: String(existing._id),
        contactId: String(existing.contactId || ""),
        name: String(existing.firstName || name),
        phone,
      };
    }
    return { action: "created", name, phone };
  }

  const webCustomer = order.customerId
    ? await CustomerModel(webConn)
        .findById(order.customerId)
        .select("email")
        .lean<AnyDoc>()
        .catch(() => null)
    : null;

  const { customer, created } = await findOrCreateEcomCustomer(erpDb, {
    businessId,
    order,
    email: toStr(webCustomer?.email),
  });
  const erpCustomerId = String(customer._id);

  await Orders.updateOne({ orderNo }, { $set: { erpCustomerId } });

  return {
    action: created ? "created" : "matched",
    erpCustomerId,
    contactId: String(customer.contactId || ""),
    name: String(customer.firstName || name),
    phone,
  };
}
