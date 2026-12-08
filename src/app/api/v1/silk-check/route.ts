import type { NextRequest } from "next/server";
import { fail, handler, ok } from "@/lib/api/response";
import { SILK_CHECK_MAX_BARCODES, checkSilkCertifiedByBarcodes } from "@/lib/silk-certified";

export const dynamic = "force-dynamic";

/**
 * Check helper for the "Silk Certified" badge.
 *
 * GET /api/v1/silk-check?barcode=9A1135
 * GET /api/v1/silk-check?barcodes=9A1135,9A1136,5C0042
 *
 * Looks each barcode up in the ERP barcodeLabel collection and reports whether its
 * `sm` field carries a value (-> the product card shows the Silk Certified badge).
 */
export const GET = handler(async (req: NextRequest) => {
  const params = req.nextUrl.searchParams;
  const barcodes = [
    ...params.getAll("barcode"),
    ...(params.get("barcodes") ?? "").split(","),
  ]
    .map((b) => b.trim())
    .filter(Boolean);

  if (!barcodes.length) return fail("VALIDATION_ERROR", "Pass ?barcode=… or ?barcodes=a,b,c", 400);
  if (barcodes.length > SILK_CHECK_MAX_BARCODES) {
    return fail("VALIDATION_ERROR", `At most ${SILK_CHECK_MAX_BARCODES} barcodes per request`, 400);
  }

  const results = await checkSilkCertifiedByBarcodes(barcodes);
  return ok(results);
});
