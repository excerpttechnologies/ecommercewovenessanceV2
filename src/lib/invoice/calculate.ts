/**
 * Pure invoice maths. Storefront prices are GST-inclusive, so GST is only ever backed out of the
 * amount already charged — never added again.
 */

import { ERP_DEFAULT_GST_RATE, normalizeGstPercent } from "@/lib/gst";

/** Re-exported so invoice code has one import for its maths. */
export { ERP_DEFAULT_GST_RATE, normalizeGstPercent };

const r2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

export const round2 = r2;

/** Invoice prefix and year code are configurable; defaults give ECOM/26/0001. */
export const INVOICE_PREFIX = (process.env.INVOICE_PREFIX || "ECOM").trim().toUpperCase();

/** "2026-12-16" → "26" (last two digits of the financial year that starts in April). */
export function invoiceYearCode(date: Date = new Date()): string {
  const startYear = date.getMonth() + 1 >= 4 ? date.getFullYear() : date.getFullYear() - 1;
  return String(startYear % 100).padStart(2, "0");
}

/** Sequential invoice number, separate from the order number: ECOM/26/0001 */
export function formatInvoiceNo(yearCode: string, seq: number, prefix: string = INVOICE_PREFIX): string {
  return `${prefix}/${yearCode}/${String(seq).padStart(4, "0")}`;
}

/** Prefix used by invoice numbers issued before ECOM/26 — kept readable, never renumbered. */
export const LEGACY_INVOICE_PREFIX = "WE/INV";

/** Shipping invoice reference. Derived from the order, so reopening it never changes. */
export function formatShippingInvoiceNo(orderNo: string): string {
  return `SHP/${orderNo}`;
}

/** GST state codes (first two digits of a GSTIN). */
export const GST_STATE_CODES: Record<string, string> = {
  "jammu and kashmir": "01",
  "himachal pradesh": "02",
  punjab: "03",
  chandigarh: "04",
  uttarakhand: "05",
  haryana: "06",
  delhi: "07",
  "new delhi": "07",
  rajasthan: "08",
  "uttar pradesh": "09",
  bihar: "10",
  sikkim: "11",
  "arunachal pradesh": "12",
  nagaland: "13",
  manipur: "14",
  mizoram: "15",
  tripura: "16",
  meghalaya: "17",
  assam: "18",
  "west bengal": "19",
  jharkhand: "20",
  odisha: "21",
  orissa: "21",
  chhattisgarh: "22",
  "madhya pradesh": "23",
  gujarat: "24",
  "dadra and nagar haveli": "26",
  "daman and diu": "26",
  maharashtra: "27",
  "andhra pradesh": "37",
  karnataka: "29",
  goa: "30",
  lakshadweep: "31",
  kerala: "32",
  "tamil nadu": "33",
  puducherry: "34",
  "andaman and nicobar islands": "35",
  telangana: "36",
  ladakh: "38",
};

/** State code for a state name, or null when the name is not recognised. */
export function stateCode(state?: string | null): string | null {
  const key = String(state ?? "").trim().toLowerCase();
  if (!key) return null;
  return GST_STATE_CODES[key] ?? null;
}

/** Seller state from the configured business address (last "City, State PIN" segment). */
export function stateFromAddress(address?: string | null): string | null {
  const match = /,\s*([A-Za-z][A-Za-z .]+?)\s+(\d{6})\s*$/.exec(String(address ?? ""));
  return match ? match[1].trim() : null;
}

/** GST portion inside a tax-inclusive amount. */
export function inclusiveGst(gross: number, ratePercent: number): number {
  const rate = Number.isFinite(ratePercent) && ratePercent > 0 ? ratePercent : ERP_DEFAULT_GST_RATE;
  return r2(gross - gross / (1 + rate / 100));
}

/** Shipping charges are GST-inclusive; rate configurable, default 18% (CGST+SGST or IGST). */
export const SHIPPING_GST_RATE = Number(process.env.SHIPPING_GST_RATE) > 0 ? Number(process.env.SHIPPING_GST_RATE) : 18;

/** SAC code fixed for all courier/shipping charges, configurable via env. */
export const SHIPPING_SAC = (process.env.SHIPPING_SAC || "996812").trim() || "996812";

/** GST already inside a GST-inclusive shipping charge, plus its taxable value. */
export function calcShipping(amount: number) {
  return lineTax(Math.max(0, Number(amount) || 0), SHIPPING_GST_RATE);
}

export interface TaxGroup {
  rate: number;
  taxableValue: number;
  gst: number;
  cgst: number;
  sgst: number;
  igst: number;
}

/**
 * Split the order's GST total into per-rate groups. The stored GST is what the customer was
 * charged, so it stays the source of truth; groups are a proportional breakdown for the tax table.
 */
export function taxBreakdown(
  items: { amount: number; gstPercent: number }[],
  orderGstTotal: number,
  intraState: boolean,
): TaxGroup[] {
  const byRate = new Map<number, { gross: number; gst: number }>();
  for (const item of items) {
    const rate = Number.isFinite(item.gstPercent) && item.gstPercent > 0 ? item.gstPercent : ERP_DEFAULT_GST_RATE;
    const gross = Number(item.amount) || 0;
    const entry = byRate.get(rate) ?? { gross: 0, gst: 0 };
    entry.gross += gross;
    entry.gst += inclusiveGst(gross, rate);
    byRate.set(rate, entry);
  }
  const totalRaw = [...byRate.values()].reduce((s, v) => s + v.gst, 0);
  const stored = r2(Number(orderGstTotal) || 0);

  return [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rate, v]) => {
      const gst = totalRaw > 0 ? r2((v.gst / totalRaw) * stored) : 0;
      const cgst = intraState ? r2(gst / 2) : 0;
      return {
        rate,
        // Taxable value excludes the GST that is inside the price.
        taxableValue: r2(v.gross - gst),
        gst,
        cgst,
        // Half first, remainder here, so CGST + SGST always equals the GST shown.
        sgst: intraState ? r2(gst - cgst) : 0,
        igst: intraState ? 0 : gst,
      };
    })
    .filter((g) => g.gst > 0 || g.taxableValue > 0);
}

/** Same-state supply (CGST + SGST) vs inter-state (IGST). Place of supply is the delivery state. */
export function isIntraState(businessState?: string | null, placeOfSupply?: string | null): boolean {
  const a = String(businessState ?? "").trim().toLowerCase();
  const b = String(placeOfSupply ?? "").trim().toLowerCase();
  if (!a || !b) return true;
  return a === b;
}

/** Taxable value and GST for one line whose price already includes GST. */
export function lineTax(amount: number, ratePercent: number) {
  const rate = Number.isFinite(ratePercent) && ratePercent > 0 ? ratePercent : ERP_DEFAULT_GST_RATE;
  const gross = r2(amount);
  const taxable = r2(gross / (1 + rate / 100));
  const gst = r2(gross - taxable);
  return { rate, gross, taxable, gst };
}

/** Allocate inclusive shipping across the order's configured product GST rates. */
export function allocateShippingByRate(
  shippingAmount: number,
  products: { amount: number; gstPercent: number }[],
): { amount: number; gstPercent: number }[] {
  const shipping = r2(Math.max(0, shippingAmount));
  if (!shipping) return [];

  const weights = new Map<number, number>();
  for (const product of products) {
    const rate = Number.isFinite(product.gstPercent) && product.gstPercent > 0
      ? product.gstPercent
      : ERP_DEFAULT_GST_RATE;
    const amount = Math.max(0, Number(product.amount) || 0);
    if (amount > 0) weights.set(rate, (weights.get(rate) ?? 0) + amount);
  }

  const entries = [...weights.entries()];
  if (!entries.length) return [{ amount: shipping, gstPercent: ERP_DEFAULT_GST_RATE }];

  const totalWeight = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let allocated = 0;
  return entries.map(([gstPercent, weight], index) => {
    const amount = index === entries.length - 1
      ? r2(shipping - allocated)
      : r2((shipping * weight) / totalWeight);
    allocated = r2(allocated + amount);
    return { amount, gstPercent };
  });
}
