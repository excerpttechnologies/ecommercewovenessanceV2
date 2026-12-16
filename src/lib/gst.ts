/** GST helpers shared by pricing, the ERP mapping and invoices. */

export const ERP_DEFAULT_GST_RATE = 5;

/**
 * GST rate as a percentage. Some RetailERP labels store the rate as a fraction (0.05 for 5%), so a
 * value below 1 is read as a fraction instead of being used as 0.05%.
 */
export function normalizeGstPercent(value: number | null | undefined): number {
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate <= 0) return ERP_DEFAULT_GST_RATE;
  return rate < 1 ? Math.round(rate * 100 * 100) / 100 : rate;
}
