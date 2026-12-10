import { getWebConnection } from "@/lib/db";
import { ProductImageExclusionModel } from "@/models/web/content.models";

const REFERENCE_BASE = "https://erp.wovenessence.in";

export function productImageReferenceKey(source: string): string {
  try {
    const url = new URL(source, REFERENCE_BASE);
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return source.split(/[?#]/, 1)[0].trim();
  }
}

export async function loadProductImageExclusions(
  skus: string[],
): Promise<Map<string, ReadonlySet<string>>> {
  const normalizedSkus = [...new Set(skus.map((sku) => sku.trim().toUpperCase()).filter(Boolean))];
  if (!normalizedSkus.length) return new Map();

  const model = ProductImageExclusionModel(await getWebConnection());
  const records = await model
    .find({ sku: { $in: normalizedSkus }, status: "excluded" })
    .select({ sku: 1, imageUrl: 1, _id: 0 })
    .lean();
  const exclusions = new Map<string, Set<string>>();
  for (const record of records) {
    const sku = String(record.sku ?? "").trim().toUpperCase();
    const imageUrl = typeof record.imageUrl === "string" ? record.imageUrl.trim() : "";
    if (!sku || !imageUrl) continue;
    const images = exclusions.get(sku) ?? new Set<string>();
    images.add(productImageReferenceKey(imageUrl));
    exclusions.set(sku, images);
  }
  return exclusions;
}
