import { BARCODE_LABEL_FIELDS as B } from "@/lib/erp-mapping";

/** Maximum stock age (in IST calendar days) allowed on the storefront. */
export const MAX_STOREFRONT_STOCK_AGE_DAYS = 360;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Fields needed to evaluate a barcodeLabel's stock age in memory. */
export const STOCK_AGE_PROJECTION = {
  [B.stockDate]: 1,
  [B.createdAt]: 1,
  [B.stockAge]: 1,
} as const;

/**
 * Earliest `stockDate` / `createdAt` timestamp that still has age <= `maxAgeDays` in IST.
 * Mirrors RetailERP `master-stock-report`: stock entered on or before `today - (maxAgeDays + 1)`
 * days has age > `maxAgeDays` and is excluded.
 */
export function stockAgeCutoffDate(
  maxAgeDays = MAX_STOREFRONT_STOCK_AGE_DAYS,
  now: Date = new Date(),
): Date {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const day = istNow.getUTCDate();
  return new Date(Date.UTC(year, month, day - maxAgeDays) - IST_OFFSET_MS);
}

/**
 * MongoDB filter keeping only `barcodeLabel` rows whose age is <= `maxAgeDays`.
 * Checks `stockDate` first, falls back to `createdAt` when `stockDate` is absent/non-date,
 * and falls back to numeric `stockAge` only when both date fields are absent.
 */
export function withinStockAgeMatch(
  maxAgeDays = MAX_STOREFRONT_STOCK_AGE_DAYS,
  now: Date = new Date(),
): Record<string, unknown> {
  const cutoff = stockAgeCutoffDate(maxAgeDays, now);
  const noStockDate = { [B.stockDate]: { $not: { $type: "date" } } };
  const noCreatedAt = { [B.createdAt]: { $not: { $type: "date" } } };
  return {
    $or: [
      { [B.stockDate]: { $gte: cutoff } },
      { $and: [noStockDate, { [B.createdAt]: { $gte: cutoff } }] },
      {
        $and: [
          noStockDate,
          noCreatedAt,
          {
            $or: [
              { [B.stockAge]: null },
              { [B.stockAge]: { $exists: false } },
              { [B.stockAge]: "" },
              { [B.stockAge]: { $lte: maxAgeDays } },
            ],
          },
        ],
      },
    ],
  };
}

function parseOptionalDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

/** In-memory equivalent of `withinStockAgeMatch` for fetched `barcodeLabel` docs. */
export function isLabelWithinStockAge(
  label: Record<string, unknown>,
  maxAgeDays = MAX_STOREFRONT_STOCK_AGE_DAYS,
  now: Date = new Date(),
): boolean {
  const cutoffMs = stockAgeCutoffDate(maxAgeDays, now).getTime();
  const stockDate = parseOptionalDate(label[B.stockDate]);
  if (stockDate) return stockDate.getTime() >= cutoffMs;

  const createdAt = parseOptionalDate(label[B.createdAt]);
  if (createdAt) return createdAt.getTime() >= cutoffMs;

  const rawAge = label[B.stockAge];
  if (rawAge != null && String(rawAge).trim() !== "") {
    const numericAge = typeof rawAge === "number" ? rawAge : Number(String(rawAge).trim());
    if (Number.isFinite(numericAge)) return numericAge <= maxAgeDays;
  }
  return true;
}
