import { BARCODE_LABEL_FIELDS as B } from "@/lib/erp-mapping";

/** Fabrics and Plain Fabrics (sold by the metre) are shown from this length up (metres). */
export const MIN_FABRIC_LENGTH = 4.5;
/** Everything else is shown only while at least one piece is left. */
export const MIN_PIECE_QUANTITY = 1;

export function minimumLengthForProductType(productType?: unknown): number | undefined {
  const normalized = typeof productType === "string" ? productType.trim().toUpperCase() : "";
  return normalized === "FABRICS" || normalized === "PLAIN FABRICS"
    ? MIN_FABRIC_LENGTH
    : undefined;
}

export function barcodeQuantityExpression() {
  return {
    $ifNull: [
      { $convert: { input: `$${B.qty}`, to: "double", onError: null, onNull: null } },
      { $convert: { input: `$${B.qtyText}`, to: "double", onError: null, onNull: null } },
    ],
  };
}

export function positiveBarcodeQuantityMatch() {
  return { $expr: { $gte: [barcodeQuantityExpression(), MIN_PIECE_QUANTITY] } };
}

export function barcodeQuantity(label: Record<string, unknown>): number {
  const parse = (raw: unknown) => {
    if (raw == null) return undefined;
    const quantity = typeof raw === "number" ? raw : Number(String(raw).trim());
    return Number.isFinite(quantity) ? quantity : undefined;
  };
  return parse(label[B.qty]) ?? parse(label[B.qtyText]) ?? 0;
}

export function hasPositiveBarcodeQuantity(label: Record<string, unknown>): boolean {
  return barcodeQuantity(label) >= MIN_PIECE_QUANTITY;
}
