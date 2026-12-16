/**
 * Pure invoice maths. Prices in this store are GST-inclusive, so GST is only ever
 * backed out of the amount already charged — never added again.
 */
export const ERP_DEFAULT_GST_RATE = 5;

const r2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

/** GST portion inside a tax-inclusive amount. */
export function inclusiveGst(gross: number, ratePercent: number): number {
  const rate = Number.isFinite(ratePercent) && ratePercent > 0 ? ratePercent : ERP_DEFAULT_GST_RATE;
  return r2(gross - gross / (1 + rate / 100));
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
 * Split the order's stored GST total into per-rate groups. The stored `gstTotal` stays the
 * source of truth; groups are only a proportional breakdown for the tax block on the invoice.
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
    .sort((a, b) => b[0] - a[0])
    .map(([rate, v]) => {
      const gst = totalRaw > 0 ? r2((v.gst / totalRaw) * stored) : 0;
      const cgst = intraState ? r2(gst / 2) : 0;
      return {
        rate,
        taxableValue: r2(v.gross),
        gst,
        cgst,
        // Half up front, remainder here, so CGST + SGST always equals the GST shown.
        sgst: intraState ? r2(gst - cgst) : 0,
        igst: intraState ? 0 : gst,
      };
    })
    .filter((g) => g.gst > 0 || g.taxableValue > 0);
}

/** Same-state supply (CGST + SGST) vs inter-state (IGST). Unknown state = intra-state. */
export function isIntraState(businessState?: string | null, placeOfSupply?: string | null): boolean {
  const a = String(businessState ?? "").trim().toLowerCase();
  const b = String(placeOfSupply ?? "").trim().toLowerCase();
  if (!a || !b) return true;
  return a === b;
}

/** "2026-12-16" → "2026-27" (Indian financial year, April–March). */
export function financialYear(date: Date): string {
  const y = date.getFullYear();
  const start = date.getMonth() + 1 >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** Sequential invoice number, separate from the order number: WE/INV/2026-27/0001 */
export function formatInvoiceNo(fy: string, seq: number): string {
  return `WE/INV/${fy}/${String(seq).padStart(4, "0")}`;
}

/** Round order money the same way checkout does (2dp). */
export const round2 = r2;
