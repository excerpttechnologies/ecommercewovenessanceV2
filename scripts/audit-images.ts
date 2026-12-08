/**
 * Image-reference and availability audit for storefront catalogues.
 *
 *   npx tsx scripts/audit-images.ts --all                    # every product in every storefront group
 *   npx tsx scripts/audit-images.ts --groups plain-fabrics --limit 500 --all
 *   npx tsx scripts/audit-images.ts --csv docs/image-audit.csv
 *
 * It reads eligible products and their customer-facing galleries, then checks each image URL.
 * It never modifies the database. CSV URLs have query strings removed to avoid persisting signed
 * storage credentials; transient failures are reported as "unknown".
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { closeConnections } from "@/lib/db";
import { mapLimit, probeImage } from "@/lib/erp-images";
import { getBarcodeImageCatalog, ERP_CATEGORY_TITLES, type StorefrontCategoryGroup } from "@/lib/barcode-image-series";

const args = process.argv.slice(2);
const valueOf = (flag: string) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const DEFAULT_GROUPS = Object.keys(ERP_CATEGORY_TITLES) as StorefrontCategoryGroup[];
const groups = (valueOf("--groups") ?? DEFAULT_GROUPS.join(",")).split(",").map((s) => s.trim()).filter(Boolean) as StorefrontCategoryGroup[];
const MAX_CATALOG_PAGE_SIZE = 96;
const limit = Math.min(MAX_CATALOG_PAGE_SIZE, Math.max(1, Number(valueOf("--limit") ?? MAX_CATALOG_PAGE_SIZE)));
const csvPath = valueOf("--csv");
const concurrency = Math.max(1, Number(valueOf("--concurrency") ?? 10));
const allPages = args.includes("--all");

function csvCell(value: string | number) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function withoutQuery(url: string) {
  try {
    const parsed = new URL(url);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return url;
  }
}

async function main() {
  const allRows: Array<{
    group: string;
    barcode: string;
    image: string;
    imageStatus: string;
  }> = [];
  let anyMissing = false;

  for (const group of groups) {
    const products = [];
    let page = 1;
    let eligibleTotal = 0;
    let pages = 1;
    do {
      const catalog = await getBarcodeImageCatalog(group, page, {}, limit);
      eligibleTotal = catalog.total;
      pages = catalog.pages;
      products.push(...catalog.items);
      page += 1;
    } while (allPages && page <= pages);

    const rows = await mapLimit(products, concurrency, async (item) => {
      const urls = [...new Set([
        ...(item.images ?? []),
        item.image,
        ...(item.erpAdditionalImages ?? []),
      ].filter((url): url is string => Boolean(url)))];
      if (!urls.length) {
        return [{ group, barcode: item.barcode, image: "", imageStatus: "no-image-reference" }];
      }
      const results = await mapLimit(urls, concurrency, (url) => probeImage(url));
      return urls.map((url, index) => ({
        group,
        barcode: item.barcode,
        image: withoutQuery(url),
        imageStatus: results[index] === true ? "loadable" : results[index] === false ? "unavailable" : "unknown",
      }));
    });
    const flattenedRows = rows.flat();
    const missing = products.filter((item) => !item.image && !item.images?.length);
    anyMissing ||= missing.length > 0;
    console.log(
      `\n${ERP_CATEGORY_TITLES[group]} [${group}]: eligible=${eligibleTotal}, inspected=${products.length}, ` +
      `withImage=${products.length - missing.length}, withoutImage=${missing.length}`,
    );
    if (missing.length) console.log(`  no image: ${missing.slice(0, 12).map((item) => item.barcode).join(", ")}${missing.length > 12 ? " …" : ""}`);
    allRows.push(...flattenedRows);
  }

  if (csvPath) {
    const header = ["group", "barcode", "image", "imageStatus"].join(",");
    const lines = allRows.map((row) =>
      [row.group, row.barcode, row.image, row.imageStatus].map(csvCell).join(","),
    );
    writeFileSync(csvPath, [header, ...lines].join("\n") + "\n", "utf8");
    console.log(`\nWrote ${csvPath} (${allRows.length} rows)`);
  }
  const uniqueImages = new Set(allRows.map((row) => row.image).filter(Boolean));
  console.log(`\nUnique image references inspected: ${uniqueImages.size}`);
  console.log(anyMissing ? "\nRESULT: some inspected products have no image reference." : "\nRESULT: every inspected product has at least one image reference.");
  if (anyMissing) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error("Image audit failed:", String((error as Error)?.message ?? error));
    process.exitCode = 1;
  })
  .finally(closeConnections);
