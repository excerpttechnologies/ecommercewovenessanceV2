import { getWebConnection } from "@/lib/db";
import { ProductPrintDescriptionModel } from "@/models/web/content.models";

export async function getImportedPrintDescriptions(
  barcodes: readonly string[],
): Promise<Map<string, string>> {
  const uniqueBarcodes = [
    ...new Set(barcodes.map((barcode) => barcode.trim().toUpperCase()).filter(Boolean)),
  ];
  if (!uniqueBarcodes.length) return new Map();

  const records = await ProductPrintDescriptionModel(await getWebConnection())
    .find({ barcode: { $in: uniqueBarcodes } }, { barcode: 1, printDescription: 1, _id: 0 })
    .lean();

  return new Map(
    records
      .filter((record) => record.barcode && record.printDescription.trim())
      .map((record) => [record.barcode.toUpperCase(), record.printDescription]),
  );
}
