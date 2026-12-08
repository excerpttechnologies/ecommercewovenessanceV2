import { getWebConnection } from "@/lib/db";
import { ProductViewsModel } from "@/models/web/product-views.model";

export const DEFAULT_PRODUCT_VIEWS = 100;

function isDuplicateKeyOnly(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const details = error as {
    code?: number;
    writeErrors?: Array<{ code?: number }>;
  };
  if (details.code === 11000) return true;
  return Boolean(details.writeErrors?.length && details.writeErrors.every((item) => item.code === 11000));
}

export async function getProductViewCounts(skus: string[]): Promise<Map<string, number>> {
  const uniqueSkus = [...new Set(skus.map((sku) => sku.trim()).filter(Boolean))];
  if (!uniqueSkus.length) return new Map();

  const Model = ProductViewsModel(await getWebConnection());
  let docs = await Model.find({ sku: { $in: uniqueSkus } }).select({ sku: 1, views: 1 }).lean();
  const found = new Set(docs.map((doc) => doc.sku));
  const missing = uniqueSkus.filter((sku) => !found.has(sku));
  if (missing.length) {
    try {
      await Model.bulkWrite(
        missing.map((sku) => ({
          updateOne: {
            filter: { sku },
            update: { $setOnInsert: { sku, views: DEFAULT_PRODUCT_VIEWS } },
            upsert: true,
          },
        })),
        { ordered: false },
      );
    } catch (error) {
      if (!isDuplicateKeyOnly(error)) throw error;
    }
    docs = await Model.find({ sku: { $in: uniqueSkus } }).select({ sku: 1, views: 1 }).lean();
  }
  const counts = new Map(docs.map((doc) => [doc.sku, doc.views]));
  return new Map(uniqueSkus.map((sku) => [sku, counts.get(sku) ?? DEFAULT_PRODUCT_VIEWS]));
}

export async function incrementProductViews(sku: string): Promise<number> {
  const Model = ProductViewsModel(await getWebConnection());
  const update = [{
    $set: {
      sku: { $literal: sku },
      views: { $add: [{ $ifNull: ["$views", DEFAULT_PRODUCT_VIEWS] }, 1] },
    },
  }];
  let doc;
  try {
    doc = await Model.findOneAndUpdate({ sku }, update, { upsert: true, new: true }).select({ views: 1 }).lean();
  } catch (error) {
    if (!isDuplicateKeyOnly(error)) throw error;
    doc = await Model.findOneAndUpdate({ sku }, update, { new: true }).select({ views: 1 }).lean();
  }
  if (!doc || !Number.isFinite(doc.views)) {
    throw new Error(`Could not increment product views for ${sku}`);
  }
  return doc.views;
}
