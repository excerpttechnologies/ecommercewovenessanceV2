import { getBarcodeLabels } from "@/repositories";
import { normalizeGstPercent } from "@/lib/gst";

/**
 * GST rate for each order line's barcode/SKU, read from the ERP barcode labels. Used by the
 * listing, the order details page and the invoices so all four show the same GST.
 */
export async function loadGstRates(skus: string[]): Promise<Map<string, number>> {
  const unique = [...new Set(skus.map((sku) => String(sku ?? "").trim()).filter(Boolean))];
  if (!unique.length) return new Map();
  try {
    const labels = await getBarcodeLabels().getByBarcodes(unique);
    const rates = new Map<string, number>();
    for (const label of labels) {
      if (label.gstPercent != null) rates.set(label.barcode, normalizeGstPercent(label.gstPercent));
    }
    return rates;
  } catch {
    // ERP unavailable: callers fall back to the rate stored on the order.
    return new Map();
  }
}
