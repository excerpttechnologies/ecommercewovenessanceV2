import { getMasterConnection } from "@/lib/db";
import { isSilkCertified } from "@/lib/silk-mark";
import { BarcodeLabelFullModel } from "@/models/erp/barcode-label-full.model";

export const SILK_CHECK_MAX_BARCODES = 100;

export interface SilkCheckResult {
  barcode: string;
  /** A barcodeLabel with this barcodeNo exists. */
  found: boolean;
  /** The label's raw `sm` value ('' when empty / absent). */
  sm: string;
  /** What decides the badge: `sm` carries a value. */
  silkCertified: boolean;
  /** How many labels carry this barcode (barcodeNo is not unique in the ERP). */
  labels: number;
}

/**
 * Looks each barcode up in barcodeLabel (by barcodeNo) and reports its `sm`.
 * When several labels share a barcode, the barcode is certified if any of them is.
 */
export async function checkSilkCertifiedByBarcodes(barcodes: string[]): Promise<SilkCheckResult[]> {
  const unique = [...new Set(barcodes.map((b) => b.trim()).filter(Boolean))];
  if (!unique.length) return [];

  const Label = BarcodeLabelFullModel(await getMasterConnection());
  const rows = await Label.find({ barcodeNo: { $in: unique } }, { barcodeNo: 1, sm: 1 }).lean();

  const byBarcode = new Map<string, { sm: string; labels: number; certified: boolean }>();
  for (const row of rows) {
    const key = String(row.barcodeNo ?? "");
    const sm = typeof row.sm === "string" ? row.sm.trim() : row.sm == null ? "" : String(row.sm);
    const prev = byBarcode.get(key) ?? { sm: "", labels: 0, certified: false };
    const certified = prev.certified || isSilkCertified(sm);
    byBarcode.set(key, { sm: prev.certified ? prev.sm : certified ? sm : prev.sm || sm, labels: prev.labels + 1, certified });
  }

  return unique.map((barcode) => {
    const hit = byBarcode.get(barcode);
    return {
      barcode,
      found: !!hit,
      sm: hit?.sm ?? "",
      silkCertified: hit?.certified ?? false,
      labels: hit?.labels ?? 0,
    };
  });
}
