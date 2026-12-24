/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Connection, FilterQuery } from "mongoose";
import { getWebConnection, toObjectIdOrString } from "@/lib/db";
import {
  ACTIVE_PRODUCT_QUERY,
  BARCODE_LABEL_FIELDS as B,
  DEFAULT_LOW_STOCK_THRESHOLD,
  ERP_BARCODE_COLLECTIONS,
  PRODUCT_FIELDS as P,
  PRODUCT_FILTER_FIELDS,
  categoryRefValue,
  mapProduct,
  productSort,
  resolvePrimaryProductImage,
  skuCandidatesFromSlug,
  toProductCard,
} from "@/lib/erp-mapping";
import { cached } from "@/lib/cache";
import { getInactiveBarcodes, getProductMetaMap } from "@/lib/product-meta-cache";
import { classificationLabel, loadClassificationNames } from "@/lib/erp-classification-names";
import { barcodeImageCandidates, mapLimit, probeImage } from "@/lib/erp-images";
import { env } from "@/lib/env";
import { escapeRegex } from "@/lib/utils";
import { normalizeBarcode, isBarcodeLike } from "@/lib/barcode-search";
import { isNewArrivalSeriesCode, NEW_ARRIVAL_SERIES_REGEX } from "@/lib/new-arrivals";
import { buildCodeFamilyQueryPatterns, scoreRelatedCodeCandidate, type RelatedCodeAttributes } from "@/lib/related-search";
import { ProductModel } from "@/models/erp/product.model";
import { ProductWebMetaModel, type ProductWebMetaDoc } from "@/models/web/content.models";
import { loadProductImageExclusions, productImageReferenceKey } from "@/lib/product-image-exclusions";
import { getImportedPrintDescriptions } from "@/lib/product-print-descriptions";
import { overlayPrintDescriptions } from "@/lib/print-description-mapping";
import { getProductViewCounts } from "@/lib/product-views";
import {
  barcodeQuantity as readBarcodeQuantity,
  hasPositiveBarcodeQuantity,
  MIN_PIECE_QUANTITY,
  minimumLengthForProductType,
  positiveBarcodeQuantityMatch,
} from "@/lib/barcode-quantity";
import { isLabelWithinStockAge, STOCK_AGE_PROJECTION, withinStockAgeMatch } from "@/lib/barcode-age";
import { isOwnProductImage } from "@/lib/image-matcher";
import type { AnyDoc } from "@/models/_util";
import {
  FILTER_KEYS,
  type DataSource,
  type FacetGroup,
  type FilterKey,
  type Paginated,
  type Product,
  type ProductCard,
  type ProductFacets,
  type ProductListParams,
} from "@/domain/types";
import type { CategoryRepository, ProductRepository } from "../types";

const FACET_LABELS: Record<FilterKey, string> = {
  fabric: "Fabric",
  weave: "Weave",
  craft: "Craft",
  occasion: "Occasion",
  color: "Colour",
  motif: "Motif / Pattern",
  border: "Border",
};
const DISCOUNT_BUCKETS = [10, 20, 30, 40, 50];
const MAX_LIMIT = 96;
const DEFAULT_BUSINESS_ID = "6a853cdefb266c4358beb548"; // TEMPLE FABRICS

function searchVariants(query: string): string[] {
  const value = query.trim();
  const singular = value.replace(/ies$/i, "y").replace(/(?<!s)s$/i, "");
  return Array.from(new Set([value, singular].filter(Boolean)));
}

/** Colour name -> swatch hex for the filter sidebar. Anything unknown falls back to a neutral. */
const SWATCHES: Record<string, string> = {
  maroon: "#7B1E2B",
  red: "#C0392B",
  mustard: "#D4A017",
  "emerald green": "#0F6B4E",
  "bottle green": "#1F4D3A",
  "royal blue": "#1F3A93",
  "peacock blue": "#0E6E7E",
  ivory: "#F4EEDC",
  black: "#1C1C1C",
  pink: "#D77FA1",
  lavender: "#A48BC7",
  orange: "#E0762A",
  teal: "#188A8A",
  beige: "#D8C9A8",
  gold: "#C9A227",
  purple: "#5E2B8A",
};

export class MongoProductRepository implements ProductRepository {
  constructor(
    private readonly conn: () => Promise<Connection>,
    private readonly source: DataSource,
    private readonly categories: CategoryRepository,
    private readonly lowStockThreshold = DEFAULT_LOW_STOCK_THRESHOLD,
  ) {}

  private async M() {
    return ProductModel(await this.conn());
  }
  private async Meta() {
    return ProductWebMetaModel(await getWebConnection());
  }

  /**
   * True if running directly against RetailERP or if the connected DB has the ERP ecommerceproduct collection.
   */
  private _isErpModeCache?: boolean;
  private async isErpMode(): Promise<boolean> {
    if (this._isErpModeCache !== undefined) return this._isErpModeCache;
    if (this.source === "erp") {
      this._isErpModeCache = true;
      return true;
    }
    try {
      const c = await this.conn();
      if (!c.db) {
        this._isErpModeCache = false;
        return false;
      }
      const collections = await c.db.listCollections({ name: ERP_BARCODE_COLLECTIONS.ecommerceProducts }).toArray();
      this._isErpModeCache = collections.length > 0;
      return this._isErpModeCache;
    } catch {
      this._isErpModeCache = false;
      return false;
    }
  }

  /* ---------- query building for Mongoose / mock mode ---------- */

  private async categoryClauses(categorySlug: string): Promise<FilterQuery<AnyDoc>[] | null> {
    const cat = await this.categories.getBySlug(categorySlug);
    if (!cat) return null;
    if (cat.parentId) {
      const parent = await this.categories.getById(cat.parentId);
      const clauses: FilterQuery<AnyDoc>[] = [{ [P.subCategory]: categoryRefValue(cat) }];
      if (parent) clauses.unshift({ [P.category]: categoryRefValue(parent) });
      return clauses;
    }
    return [{ [P.category]: categoryRefValue(cat) }];
  }

  /** Everything except the attribute (facet) filters. */
  private async baseMatch(params: ProductListParams): Promise<FilterQuery<AnyDoc> | null> {
    const and: FilterQuery<AnyDoc>[] = [ACTIVE_PRODUCT_QUERY];

    if (params.category) {
      const clauses = await this.categoryClauses(params.category);
      if (!clauses) return null; // unknown category -> empty result
      and.push(...clauses);
    }
    if (params.priceMin != null || params.priceMax != null) {
      const range: Record<string, number> = {};
      if (params.priceMin != null) range.$gte = params.priceMin;
      if (params.priceMax != null) range.$lte = params.priceMax;
      and.push({ [P.sellingPrice]: range });
    }
    if (params.discountMin) and.push({ [P.discountPercent]: { $gte: params.discountMin } });
    if (params.inStock === true) and.push({ [P.stockQty]: { $gt: 0 } });
    if (params.inStock === false)
      and.push({ $or: [{ [P.stockQty]: { $lte: 0 } }, { [P.stockQty]: { $exists: false } }] });
    if (params.newArrivals) {
      and.push({
        $or: [
          { [P.sku]: NEW_ARRIVAL_SERIES_REGEX },
          { [P.barcode]: NEW_ARRIVAL_SERIES_REGEX },
        ],
      });
    }
    if (params.skus?.length) and.push({ [P.sku]: { $in: params.skus } });
    if (params.ids?.length) and.push({ _id: { $in: params.ids.map(toObjectIdOrString) } });
    if (params.tags?.length) and.push({ [P.tags]: { $in: params.tags } });
    if (params.q?.trim()) {
      const patterns = searchVariants(params.q).map((value) => new RegExp(escapeRegex(value), "i"));
      const searchableFields = [
        P.name,
        P.sku,
        P.barcode,
        "barcodeNo",
        "publishedBarcodes",
        P.category,
        P.subCategory,
        P.fabric,
        P.weave,
        P.craft,
        P.motif,
        P.color,
        P.tags,
        P.description,
      ];
      and.push({
        $or: [
          ...searchableFields.flatMap((field) => patterns.map((pattern) => ({ [field]: pattern }))),
        ],
      });
    }
    return and.length === 1 ? and[0] : { $and: and };
  }

  /** Attribute filters only, optionally excluding one key (for facet counts). */
  private facetMatch(params: ProductListParams, exclude?: FilterKey): FilterQuery<AnyDoc> {
    const and: FilterQuery<AnyDoc>[] = [];
    for (const key of FILTER_KEYS) {
      if (key === exclude) continue;
      const values = params.filters?.[key];
      if (values?.length) and.push({ [PRODUCT_FILTER_FIELDS[key]]: { $in: values } });
    }
    if (!and.length) return {};
    return and.length === 1 ? and[0] : { $and: and };
  }

  private async fullMatch(params: ProductListParams): Promise<FilterQuery<AnyDoc> | null> {
    const base = await this.baseMatch(params);
    if (!base) return null;
    const facet = this.facetMatch(params);
    return Object.keys(facet).length ? { $and: [base, facet] } : base;
  }

  /* ---------- hydration (ERP doc -> domain + web meta overlay) ---------- */

  private async hydrate(docs: (AnyDoc | Product)[]): Promise<Product[]> {
    const products = docs.map((d) => {
      if (
        d &&
        typeof d === "object" &&
        "pricing" in d &&
        "stock" in d &&
        typeof (d as Product).pricing === "object" &&
        typeof (d as Product).stock === "object"
      ) {
        return d as Product;
      }
      return mapProduct(d, { source: this.source, lowStockThreshold: this.lowStockThreshold });
    });
    if (!products.length) return products;
    const Meta = await this.Meta();
    const [metas, importedDescriptions] = await Promise.all([
      Meta.find({ sku: { $in: products.map((p) => p.sku) } }).lean() as Promise<ProductWebMetaDoc[]>,
      getImportedPrintDescriptions(products.map((product) => product.sku)),
    ]);
    const bySku = new Map(metas.map((m) => [m.sku, m]));

    return products.map((p) => {
      const m = bySku.get(p.sku);
      const printDescription =
        importedDescriptions.get(p.sku.trim().toUpperCase())
        ?? m?.printDescriptionOverride?.trim()
        ?? p.printDescription;
      if (!m) {
        return printDescription === p.printDescription ? p : { ...p, printDescription };
      }
      const sellingPrice = m.priceOverride ?? p.pricing.sellingPrice;
      return {
        ...p,
        slug: m.slug || p.slug,
        printDescription,
        images: [...p.images, ...(m.extraImages ?? [])],
        tags: Array.from(new Set([...p.tags, ...(m.webTags ?? [])])),
        pricing: m.priceOverride == null
          ? p.pricing
          : {
              ...p.pricing,
              sellingPrice,
              discountPercent: p.pricing.mrp > sellingPrice
                ? Math.round(((p.pricing.mrp - sellingPrice) / p.pricing.mrp) * 100)
                : 0,
            },
        web: {
          seoTitle: m.seoTitle ?? undefined,
          seoDescription: m.seoDescription ?? undefined,
          cardTitle: m.cardTitle ?? undefined,
          cardDescription: m.cardDescription ?? undefined,
          priceOverride: m.priceOverride ?? undefined,
          isFeatured: m.isFeatured ?? false,
          salesCount: m.salesCount ?? 0,
          silkMarkCertified: m.silkMarkCertified ?? false,
          silkMarkNumber: m.silkMarkNumber ?? undefined,
        },
      };
    });
  }

  private async withProductCardViews(items: ProductCard[]): Promise<ProductCard[]> {
    if (!items.length) return items;
    const counts = await getProductViewCounts(items.map((item) => item.sku));
    return items.map((item) => ({ ...item, views: counts.get(item.sku) ?? 100 }));
  }

  private async withBarcodePrintDescriptions<T extends ProductCard>(items: T[]): Promise<T[]> {
    if (!items.length) return items;

    const imported = await getImportedPrintDescriptions(items.map((item) => item.sku));
    const descriptions = new Map<string, string>();
    if (await this.isErpMode()) {
      const barcodes = [...new Set(items.map((item) => item.sku.trim().toUpperCase()).filter(Boolean))];
      const connection = await this.conn();
      if (connection.db && barcodes.length) {
        const labels = await connection.db
          .collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.labels)
          .find({ [B.barcode]: { $in: barcodes } }, { projection: { [B.barcode]: 1, [B.printDescription]: 1 } })
          .sort({ _id: -1 })
          .toArray();
        for (const label of labels) {
          const barcode = String(label[B.barcode] ?? "").trim().toUpperCase();
          const description = String(label[B.printDescription] ?? "").trim();
          if (barcode && description && !descriptions.has(barcode)) {
            descriptions.set(barcode, description);
          }
        }
      }
    }
    for (const [barcode, description] of imported) descriptions.set(barcode, description);

    return overlayPrintDescriptions(items, descriptions);
  }

  /* =========================================================================
   * RetailERP Catalog Search Engine (Grooretailerp1)
   *
   * Backed directly by `ecommerceproduct` and `barcodeLabel`.
   * Maps parent products with child variants, resolves barcodes, product codes,
   * SKUs, names, descriptions, classifications, price ranges, and inventory.
   * ========================================================================= */

  private async erpList(params: ProductListParams): Promise<Paginated<ProductCard>> {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, params.limit ?? 24));
    const conn = await this.conn();
    if (!conn.db) return { items: [], total: 0, page, limit, pages: 1 };

    const db = conn.db;
    const rawQuery = (params.q ?? "").trim();
    const normalizedQuery = normalizeBarcode(rawQuery);
    const upperQuery = normalizedQuery;
    const queryRx = rawQuery ? new RegExp(escapeRegex(rawQuery), "i") : null;
    const isBarcodeQuery = isBarcodeLike(rawQuery);

    if (normalizedQuery) {
      // -------------------------------------------------------------
      // Priority 1: Exact Barcode Match
      // -------------------------------------------------------------
      const exactBarcodeFilter: AnyDoc = {
        $or: [
          { [B.barcode]: normalizedQuery },
          { [B.oldBarcode]: normalizedQuery },
        ],
      };
      if (params.inStock) {
        exactBarcodeFilter.$and = [{ [B.status]: "IN_STOCK" }, positiveBarcodeQuantityMatch(), withinStockAgeMatch()];
      }
      const exactBarcodeLabels = await db.collection(ERP_BARCODE_COLLECTIONS.labels).find(exactBarcodeFilter, {
        projection: {
          [B.barcode]: 1,
          [B.oldBarcode]: 1,
          [B.qty]: 1,
          [B.qtyText]: 1,
          [B.retailPrice]: 1,
          [B.offerPrice]: 1,
          [B.itemName]: 1,
          [B.itemCode]: 1,
          [B.description]: 1,
          [B.printDescription]: 1,
          [B.uom]: 1,
          [B.uomType]: 1,
          imageUrl: 1,
          image: 1,
          filePath: 1,
          [B.status]: 1,
          ...STOCK_AGE_PROJECTION,
        }
      }).toArray();

      const exactEcomByBarcode = await db.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts).findOne({
        isPublished: true,
        status: { $in: ["active", "Active", "ACTIVE"] },
        $or: [
          { publishedBarcodes: normalizedQuery },
          { barcode: normalizedQuery, publishedBarcodes: { $exists: false } },
        ],
      });

      if (exactEcomByBarcode) {
        const productCategory = exactEcomByBarcode?.productType || exactBarcodeLabels[0]?.[B.itemName] || "Sarees";
        if (params.category && !new RegExp(`^${escapeRegex(params.category)}$`, "i").test(productCategory)) {
          return { items: [], total: 0, page: 1, limit, pages: 0 };
        }
        const matchedEcom = await this.filterEcomByFilters(db, [exactEcomByBarcode], params.filters);
        if (!matchedEcom.length) {
          return { items: [], total: 0, page: 1, limit, pages: 0 };
        }

        const inStockLabels = exactBarcodeLabels.filter((l) =>
          String(l[B.status] ?? "").toUpperCase() === "IN_STOCK"
          && isLabelWithinStockAge(l)
          && (!params.inStock || hasPositiveBarcodeQuantity(l)),
        );
        const bQty = inStockLabels.reduce((sum, label) => sum + readBarcodeQuantity(label), 0);
        const minLength = minimumLengthForProductType(productCategory);
        if (params.inStock && (bQty < MIN_PIECE_QUANTITY || (minLength != null && bQty < minLength))) {
          return { items: [], total: 0, page: 1, limit, pages: 0 };
        }
        const firstLabel = inStockLabels[0] || exactBarcodeLabels[0];

        const mrp = (firstLabel && Number(firstLabel[B.retailPrice])) || Number(exactEcomByBarcode?.barcodePriceOverride) || 0;
        const offer = firstLabel && Number(firstLabel[B.offerPrice]) ? Number(firstLabel[B.offerPrice]) : null;
        const sellingPrice = offer && offer > 0 && offer < mrp ? offer : mrp;

        if (params.priceMin != null && sellingPrice < params.priceMin) {
          return { items: [], total: 0, page: 1, limit, pages: 0 };
        }
        if (params.priceMax != null && sellingPrice > params.priceMax) {
          return { items: [], total: 0, page: 1, limit, pages: 0 };
        }

        const primaryImage = resolvePrimaryProductImage(normalizedQuery, firstLabel, exactEcomByBarcode?.image);
        const uom = firstLabel?.[B.uom] || firstLabel?.[B.uomType] || "Pc";
        const uomType = firstLabel?.[B.uomType] || firstLabel?.[B.uom] || "PC";

        const displayName = exactEcomByBarcode?.displayName || firstLabel?.[B.itemName] || firstLabel?.[B.description] || firstLabel?.[B.printDescription] || exactEcomByBarcode?.ecommItemCode || normalizedQuery;
        const slugName = displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const slug = `${slugName}-${normalizedQuery.toLowerCase()}`.replace(/^-+|-+$/g, "");

        const singleProduct: ProductCard = {
          id: firstLabel ? String(firstLabel._id) : `${String(exactEcomByBarcode?._id ?? "prod")}-${normalizedQuery}`,
          sku: normalizedQuery,
          name: displayName,
          printDescription: firstLabel?.[B.printDescription] || undefined,
          category: productCategory,
          subCategory: exactEcomByBarcode?.productType,
          uom,
          uomType,
          slug,
          pricing: {
            mrp,
            sellingPrice,
            discountPercent: mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0,
            gstPercent: 5,
            currency: "INR",
          },
          stock: {
            qty: bQty,
            status: bQty <= 0 ? "out_of_stock" : bQty <= 3 ? "low_stock" : "in_stock",
          },
          images: primaryImage ? [primaryImage] : [],
          source: "erp",
          isNewArrival: isNewArrivalSeriesCode(normalizedQuery),
        };

        const validItems = await this.finalizeCards([singleProduct]);
        return {
          items: validItems,
          total: validItems.length,
          page: 1,
          limit,
          pages: validItems.length ? 1 : 0,
        };
      }

      // -------------------------------------------------------------
      // Priority 2: Exact Product Code / SKU Match
      // -------------------------------------------------------------
      const exactCodeEcomDocs = await db.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts).find({
        isPublished: true,
        status: { $in: ["active", "Active", "ACTIVE"] },
        $or: [
          { ecommItemCode: normalizedQuery },
          { itemCode: normalizedQuery },
        ],
      }).toArray();

      if (exactCodeEcomDocs.length > 0) {
        const categoryFiltered = params.category
          ? exactCodeEcomDocs.filter((p) => new RegExp(`^${escapeRegex(params.category!)}$`, "i").test(p.productType || ""))
          : exactCodeEcomDocs;
        const filteredEcom = await this.filterEcomByFilters(db, categoryFiltered, params.filters);

        const codeItems: ProductCard[] = [];
        for (const p of filteredEcom) {
          const primaryBarcode = (Array.isArray(p.publishedBarcodes) && p.publishedBarcodes[0]) || p.barcode || normalizedQuery;
          const pLabels = await db.collection(ERP_BARCODE_COLLECTIONS.labels).find({
            [B.barcode]: primaryBarcode,
          }, {
            projection: {
              [B.barcode]: 1,
              [B.qty]: 1,
              [B.qtyText]: 1,
              [B.retailPrice]: 1,
              [B.offerPrice]: 1,
              imageUrl: 1,
              image: 1,
              filePath: 1,
              [B.uom]: 1,
              [B.uomType]: 1,
              [B.status]: 1,
              ...STOCK_AGE_PROJECTION,
            }
          }).toArray();

          const inStockP = pLabels.filter((label) =>
            String(label[B.status] ?? "").toUpperCase() === "IN_STOCK"
            && isLabelWithinStockAge(label)
            && (!params.inStock || hasPositiveBarcodeQuantity(label)),
          );
          const pQty = inStockP.reduce((sum, label) => sum + readBarcodeQuantity(label), 0);
          const minLength = minimumLengthForProductType(p.productType);
          if (params.inStock && (pQty < MIN_PIECE_QUANTITY || (minLength != null && pQty < minLength))) continue;
          const firstL = inStockP[0] || pLabels[0];

          const mrp = (firstL && Number(firstL[B.retailPrice])) || Number(p.barcodePriceOverride) || 0;
          const offer = firstL && Number(firstL[B.offerPrice]) ? Number(firstL[B.offerPrice]) : null;
          const sellingPrice = offer && offer > 0 && offer < mrp ? offer : mrp;

          if (params.priceMin != null && sellingPrice < params.priceMin) continue;
          if (params.priceMax != null && sellingPrice > params.priceMax) continue;

          const primaryImage = resolvePrimaryProductImage(primaryBarcode, firstL, p.image);
          const uom = firstL?.[B.uom] || firstL?.[B.uomType] || "Pc";
          const uomType = firstL?.[B.uomType] || firstL?.[B.uom] || "PC";
          const displayName = p.displayName || p.ecommItemCode || normalizedQuery;
          const slugName = displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          const slug = `${slugName}-${primaryBarcode.toLowerCase()}`.replace(/^-+|-+$/g, "");

          codeItems.push({
            id: firstL ? String(firstL._id) : `${String(p._id)}-${primaryBarcode}`,
            sku: primaryBarcode,
            name: displayName,
            category: p.productType || "Sarees",
            subCategory: p.productType,
            uom,
            uomType,
            slug,
            pricing: {
              mrp,
              sellingPrice,
              discountPercent: mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0,
              gstPercent: 5,
              currency: "INR",
            },
            stock: {
              qty: pQty,
              status: pQty <= 0 ? "out_of_stock" : pQty <= 3 ? "low_stock" : "in_stock",
            },
            images: primaryImage ? [primaryImage] : [],
            source: "erp",
            isNewArrival: isNewArrivalSeriesCode(primaryBarcode),
          });
        }

        const validCodeItems = await this.finalizeCards(codeItems);
        return {
          items: validCodeItems,
          total: validCodeItems.length,
          page: 1,
          limit,
          pages: validCodeItems.length ? 1 : 0,
        };
      }

      // -------------------------------------------------------------
      // Priority 3: Invalid Barcode Guard
      // -------------------------------------------------------------
      // If the query was formatted like a barcode or code token, and yielded
      // NO exact barcode and NO exact product code in the ERP database,
      // return 0 results rather than falling back to broad partial matches.
      if (isBarcodeQuery) {
        return {
          items: [],
          total: 0,
          page: 1,
          limit,
          pages: 0,
        };
      }
    }

    // -------------------------------------------------------------
    // Priority 4: Partial Search Fallback (for general text queries)
    // -------------------------------------------------------------
    let matchingBarcodes: string[] = [];
    if (rawQuery) {
      const textQuery = {
        $or: [
          { [B.barcode]: queryRx },
          { [B.oldBarcode]: queryRx },
          { [B.itemCode]: queryRx },
          { [B.itemName]: queryRx },
          { [B.description]: queryRx },
          { [B.printDescription]: queryRx },
          { [B.designNo]: queryRx },
        ],
      };
      const labelMatches = await db.collection(ERP_BARCODE_COLLECTIONS.labels).find(
        params.inStock ? { $and: [textQuery, withinStockAgeMatch()] } : textQuery,
        { projection: { [B.barcode]: 1 } },
      ).limit(200).toArray();

      matchingBarcodes = [...new Set(labelMatches.map((l) => String(l[B.barcode] ?? "")).filter(Boolean))];
    }

    // 2. Query parent EcommerceProducts
    const ecomFilter: AnyDoc = {
      isPublished: true,
      status: "active",
    };

    if (rawQuery) {
      const orClauses: AnyDoc[] = [
        { displayName: queryRx },
        { ecommItemCode: queryRx },
        { printDescriptionOverride: queryRx },
        { productType: queryRx },
      ];
      if (matchingBarcodes.length) {
        orClauses.push({ publishedBarcodes: { $in: matchingBarcodes } });
        orClauses.push({ barcode: { $in: matchingBarcodes } });
      }
      ecomFilter.$or = orClauses;
    }

    if (params.category) {
      ecomFilter.productType = new RegExp(`^${escapeRegex(params.category)}$`, "i");
    }
    if (params.newArrivals) {
      ecomFilter.$and = [
        ...(Array.isArray(ecomFilter.$and) ? ecomFilter.$and : []),
        {
          $or: [
            { publishedBarcodes: NEW_ARRIVAL_SERIES_REGEX },
            { barcode: NEW_ARRIVAL_SERIES_REGEX },
          ],
        },
      ];
    }

    const rawEcomDocs = await db.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts).find(ecomFilter).toArray();
    const ecomDocs = await this.filterEcomByFilters(db, rawEcomDocs, params.filters);

    // 3. Map parent ecommerce products
    const items: ProductCard[] = [];
    const handledBarcodes = new Set<string>();

    // Collect all barcodes across parent products for a single batched query
    const allParentBarcodes: string[] = [];
    for (const p of ecomDocs) {
      const barcodes = Array.isArray(p.publishedBarcodes)
        ? (p.publishedBarcodes as string[])
        : (p.isPublished && p.barcode ? [String(p.barcode)] : []);
      for (const b of barcodes) {
        allParentBarcodes.push(b);
        handledBarcodes.add(b);
      }
    }

    // Single batched query for in-stock labels with lean projection and chunking
    const CHUNK_SIZE = 500;
    const barcodeChunks: string[][] = [];
    for (let i = 0; i < allParentBarcodes.length; i += CHUNK_SIZE) {
      barcodeChunks.push(allParentBarcodes.slice(i, i + CHUNK_SIZE));
    }
    const inStockLabels = barcodeChunks.length
      ? (
          await Promise.all(
            barcodeChunks.map((chunk) =>
              db.collection(ERP_BARCODE_COLLECTIONS.labels).find({
                $and: [
                  {
                    [B.barcode]: { $in: chunk },
                    [B.status]: "IN_STOCK",
                  },
                  withinStockAgeMatch(),
                  ...(params.inStock ? [positiveBarcodeQuantityMatch()] : []),
                ],
              },
                {
                  projection: {
                    [B.barcode]: 1,
                    [B.qty]: 1,
                    [B.qtyText]: 1,
                    [B.retailPrice]: 1,
                    [B.offerPrice]: 1,
                    imageUrl: 1,
                    image: 1,
                    filePath: 1,
                    ...STOCK_AGE_PROJECTION,
                  },
                },
              ).toArray(),
            ),
          )
        ).flat()
      : [];

    const labelsByBarcode = new Map<string, AnyDoc[]>();
    for (const l of inStockLabels) {
      if (!isLabelWithinStockAge(l)) continue;
      const b = String(l[B.barcode] ?? "");
      let arr = labelsByBarcode.get(b);
      if (!arr) {
        arr = [];
        labelsByBarcode.set(b, arr);
      }
      arr.push(l);
    }

    for (const p of ecomDocs) {
      const barcodes = Array.isArray(p.publishedBarcodes)
        ? (p.publishedBarcodes as string[])
        : (p.isPublished && p.barcode ? [String(p.barcode)] : []);

      if (barcodes.length === 0) {
        continue;
      }

      const slugName = (p.displayName || p.ecommItemCode || "product").toLowerCase().replace(/[^a-z0-9]+/g, "-");

      for (const b of barcodes) {
        if (params.newArrivals && !isNewArrivalSeriesCode(b)) continue;
        const bLabels = labelsByBarcode.get(b) ?? [];
        const bQty = bLabels.reduce((sum, label) => sum + readBarcodeQuantity(label), 0);
        const minLength = minimumLengthForProductType(p.productType);
        if (params.inStock && (bQty < MIN_PIECE_QUANTITY || (minLength != null && bQty < minLength))) continue;

        const firstLabel = bLabels[0];
        const mrp = (firstLabel && Number(firstLabel[B.retailPrice])) || Number(p.barcodePriceOverride) || 0;
        const offer = firstLabel && Number(firstLabel[B.offerPrice]) ? Number(firstLabel[B.offerPrice]) : null;
        const sellingPrice = offer && offer > 0 && offer < mrp ? offer : mrp;

        if (params.priceMin != null && sellingPrice < params.priceMin) continue;
        if (params.priceMax != null && sellingPrice > params.priceMax) continue;

        const primaryImage = resolvePrimaryProductImage(b, firstLabel, p.image);
        const uom = firstLabel?.[B.uom] || firstLabel?.[B.uomType] || "Pc";
        const uomType = firstLabel?.[B.uomType] || firstLabel?.[B.uom] || "PC";

        const slug = `${slugName}-${b.toLowerCase()}`.replace(/^-+|-+$/g, "");

        items.push({
          id: firstLabel ? String(firstLabel._id) : `${String(p._id)}-${b}`,
          sku: b,
          name: p.displayName || p.ecommItemCode || "Woven Essence Product",
          category: p.productType || "Sarees",
          subCategory: p.productType,
          uom,
          uomType,
          slug,
          pricing: {
            mrp,
            sellingPrice,
            discountPercent: mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0,
            gstPercent: 5,
            currency: "INR",
          },
          stock: {
            qty: bQty,
            status: bQty <= 0 ? "out_of_stock" : bQty <= 3 ? "low_stock" : "in_stock",
          },
          images: primaryImage ? [primaryImage] : [],
          source: "erp",
          isNewArrival: isNewArrivalSeriesCode(b),
        });
      }
    }

    // 4. Standalone in-stock barcode labels are omitted so that only products
    // explicitly published in Retail ERP (ecommerceproduct.isPublished = true) are displayed.

    // 5. Sort
    if (params.sort === "price_asc") {
      items.sort((a, b) => a.pricing.sellingPrice - b.pricing.sellingPrice);
    } else if (params.sort === "price_desc") {
      items.sort((a, b) => b.pricing.sellingPrice - a.pricing.sellingPrice);
    } else if (params.sort === "oldest") {
      items.reverse();
    } else if (rawQuery) {
      // Prioritize exact barcode / code matches to the top
      items.sort((a, b) => {
        const aExact = a.sku.toUpperCase() === upperQuery ? 1 : 0;
        const bExact = b.sku.toUpperCase() === upperQuery ? 1 : 0;
        return bExact - aExact;
      });
    }

    // 6. Overlay productWebMeta, hide website-inactive SKUs, and verify valid accessible images
    const visibleItems = await this.finalizeCards(items);

    const total = visibleItems.length;
    const paginatedItems = visibleItems.slice((page - 1) * limit, page * limit);

    return {
      items: paginatedItems,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  private async filterEcomByFilters(
    db: NonNullable<Connection["db"]>,
    docs: AnyDoc[],
    filters?: ProductListParams["filters"],
  ): Promise<AnyDoc[]> {
    if (!docs.length || !filters) return docs;
    const activeEntries = Object.entries(filters).filter(([, vals]) => Array.isArray(vals) && vals.length > 0);
    if (!activeEntries.length) return docs;

    const fieldMap: Record<string, { ids: string; text: string }> = {
      fabric: { ids: "byFabric", text: "fabricDescription" },
      weave: { ids: "byWeave", text: "weaveDescription" },
      craft: { ids: "byCraft", text: "craftDescription" },
      occasion: { ids: "byOccasion", text: "occasionDescription" },
      color: { ids: "byColour", text: "colourDescription" },
      motif: { ids: "byDesign", text: "designDescription" },
      border: { ids: "byBorder", text: "borderDescription" },
    };

    const allIds: string[] = [];
    for (const d of docs) {
      for (const { ids } of Object.values(fieldMap)) {
        const arr = Array.isArray(d[ids]) ? d[ids] : [];
        for (const v of arr) {
          if (v != null) allIds.push(String(v));
        }
      }
    }
    const fakeConn = { db } as Connection;
    const names = await loadClassificationNames(fakeConn, allIds);

    return docs.filter((doc) =>
      activeEntries.every(([key, selected]) => {
        const cfg = fieldMap[key];
        const expected = selected!.map((s) => s.trim().toLowerCase()).filter(Boolean);
        const rawVals: string[] = [];
        if (cfg) {
          const ids = Array.isArray(doc[cfg.ids]) ? doc[cfg.ids] : [];
          for (const id of ids) rawVals.push(String(id));
          if (typeof doc[cfg.text] === "string" && doc[cfg.text].trim()) rawVals.push(doc[cfg.text]);
        }
        const custom = doc.customFilters && typeof doc.customFilters === "object" ? doc.customFilters[key] : undefined;
        if (Array.isArray(custom)) {
          for (const c of custom) rawVals.push(String(c));
        }
        return rawVals.some((val) => {
          const lower = val.trim().toLowerCase();
          const label = classificationLabel(val.trim(), names)?.toLowerCase();
          return expected.includes(lower) || Boolean(label && expected.includes(label));
        });
      }),
    );
  }

  private async finalizeCards<T extends ProductCard>(cards: T[]): Promise<T[]> {
    if (!cards.length) return cards;
    await this.applyProductWebMeta(cards);
    // Search / listing / related cards: a product with no loadable photo is not shown until it has one.
    return this.verifyVisibleWithImages(cards, true);
  }

  /**
   * @param requireImage drop entries that end up with no loadable photo. Only the customer-facing
   * card paths set it; cart, wishlist and shipping lookups (getBySkus) must keep every product.
   */
  private async verifyVisibleWithImages<T extends { sku: string; images: string[]; printDescription?: string }>(entries: T[], requireImage = false): Promise<T[]> {
    if (!entries.length) return entries;
    const [imageExclusions, importedDescriptions] = await Promise.all([
      loadProductImageExclusions(entries.map((entry) => entry.sku)),
      getImportedPrintDescriptions(entries.map((entry) => entry.sku)),
    ]);
    // Photos chosen by the website admin are trusted as the product's own whatever their file name.
    const adminImages = new Map<string, Set<string>>();
    try {
      const metas = await getProductMetaMap();
      for (const entry of entries) {
        const meta = metas.get(entry.sku);
        if (meta) adminImages.set(entry.sku, new Set([...(meta.extraImages ?? [])].filter((image): image is string => typeof image === "string")));
      }
    } catch {
      // best-effort
    }
    let inactiveSet = new Set<string>();
    try {
      inactiveSet = new Set((await getInactiveBarcodes()).map((s) => s.trim().toUpperCase()));
    } catch {
      // best-effort web meta exclusion
    }
    const checked = await mapLimit(entries, 12, async (entry) => {
      if (inactiveSet.has(entry.sku.trim().toUpperCase())) return undefined;
      const excluded = imageExclusions.get(entry.sku.trim().toUpperCase()) ?? new Set<string>();
      const isExcluded = (image: string) => excluded.has(productImageReferenceKey(image));
      const verify = async (sources: string[]) => {
        const valid: string[] = [];
        for (const img of sources) {
          if (!img || valid.includes(img) || isExcluded(img)) continue;
          // Strict: only this product's own photo, never another product's or a shared default.
          if (!adminImages.get(entry.sku)?.has(img) && !isOwnProductImage(img, entry.sku)) continue;
          const ok = await probeImage(img);
          if (ok === true) valid.push(img);
        }
        return valid;
      };
      let validImages = await verify(entry.images ?? []);
      if (!validImages.length) {
        const fallbacks = barcodeImageCandidates(entry.sku, {
          base: env.ERP_IMAGE_BASE,
          imageBase: env.NEXT_PUBLIC_IMAGE_BASE_URL,
          spacesHosts: env.ERP_IMAGE_SPACES_HOSTS,
        });
        if (!fallbacks.some(isExcluded)) validImages = await verify(fallbacks);
      }
      if (requireImage && !validImages.length) return undefined;
      const updated = { ...entry, images: validImages };
      const printDescription = importedDescriptions.get(entry.sku.trim().toUpperCase());
      if (printDescription) updated.printDescription = printDescription;
      return updated;
    });
    return checked.filter((c): c is T => Boolean(c));
  }

  private async applyProductWebMeta(items: ProductCard[]): Promise<void> {
    if (!items.length) return;
    try {
      const metas = await getProductMetaMap();
      for (const item of items) {
        const m = metas.get(item.sku);
        if (m) {
          if (m.printDescriptionOverride?.trim()) item.printDescription = m.printDescriptionOverride.trim();
          if (m.cardTitle) item.web = { ...item.web, cardTitle: m.cardTitle };
          if (m.cardDescription) item.web = { ...item.web, cardDescription: m.cardDescription };
          if (m.priceOverride != null) {
            item.pricing.sellingPrice = m.priceOverride;
            item.web = { ...item.web, priceOverride: m.priceOverride };
          }
          if (m.slug) item.slug = m.slug;
          if (m.extraImages?.length) item.images = [...item.images, ...m.extraImages];
        }
      }
    } catch {
      // web meta overlay is best-effort
    }
  }

  private async erpFacets(params: ProductListParams): Promise<ProductFacets> {
    const listRes = await this.erpList({ ...params, page: 1, limit: MAX_LIMIT });
    const prices = listRes.items.map((i) => i.pricing.sellingPrice);
    const minPrice = prices.length ? Math.min(...prices) : 0;
    const maxPrice = prices.length ? Math.max(...prices) : 0;

    let inStock = 0;
    let outOfStock = 0;
    for (const item of listRes.items) {
      if (item.stock.qty > 0) inStock++;
      else outOfStock++;
    }

    const conn = await this.conn();
    const groups: FacetGroup[] = [];

    if (conn.db) {
      try {
        const fakeConn = { db: conn.db } as Connection;
        const ecomQuery: AnyDoc = {
          isPublished: true,
          status: { $in: ["active", "Active", "ACTIVE"] },
          ...(params.category ? { productType: new RegExp(`^${escapeRegex(params.category)}$`, "i") } : {}),
        };
        const ecomDocs = await conn.db.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
          .find(ecomQuery, {
            projection: {
              byWeave: 1, byFabric: 1, byCraft: 1, byOccasion: 1, byColour: 1,
              weaveDescription: 1, fabricDescription: 1, craftDescription: 1, occasionDescription: 1, colourDescription: 1,
              imageStatus: 1, image: 1,
            },
          })
          .toArray();
        const withImage = ecomDocs.filter((d) => d.imageStatus !== "missing" && d.imageStatus !== "broken");
        const defs: Array<[FilterKey, string, string, string]> = [
          ["fabric", "By Fabrics", "byFabric", "fabricDescription"],
          ["weave", "By Weave", "byWeave", "weaveDescription"],
          ["craft", "By Craft", "byCraft", "craftDescription"],
          ["occasion", "By Occasion", "byOccasion", "occasionDescription"],
          ["color", "By Colour", "byColour", "colourDescription"],
        ];
        const allIds = withImage.flatMap((d) => defs.flatMap(([, , field]) =>
          (Array.isArray(d[field]) ? d[field] : []).map((id) => String(id)),
        ));
        const names = await loadClassificationNames(fakeConn, allIds);
        for (const [key, label, idField, textField] of defs) {
          const counts = new Map<string, number>();
          for (const d of withImage) {
            const seen = new Set<string>();
            const vals = [
              ...(Array.isArray(d[idField]) ? d[idField].map((id) => String(id)) : []),
              ...(typeof d[textField] === "string" && d[textField].trim() ? [d[textField].trim()] : []),
            ];
            for (const v of vals) {
              const resolved = classificationLabel(v, names);
              if (resolved) seen.add(resolved);
            }
            for (const r of seen) counts.set(r, (counts.get(r) ?? 0) + 1);
          }
          if (counts.size) {
            groups.push({
              key,
              label,
              options: [...counts.entries()]
                .map(([value, count]) => ({ value, label: value, count }))
                .sort((a, b) => a.label.localeCompare(b.label)),
            });
          }
        }
      } catch {
        // classifications lookup is best-effort
      }
    }

    return {
      groups,
      price: { min: minPrice, max: maxPrice },
      availability: { inStock, outOfStock },
      discount: DISCOUNT_BUCKETS.map((b) => ({ minPercent: b, count: listRes.items.filter((i) => i.pricing.discountPercent >= b).length })).filter((x) => x.count > 0),
      total: listRes.total,
    };
  }

  private async erpGetBySku(sku: string, options?: { skipCache?: boolean }): Promise<Product | null> {
    if (!sku) return null;
    const cleanSku = String(sku).trim();
    const upperSku = cleanSku.toUpperCase();
    const fetchFresh = async () => {
      const conn = await this.conn();
      if (!conn.db) return null;
      const db = conn.db;

      // 1. FAST PATH: Parallel indexed lookups on barcodeLabel and ecommerceProducts (<40ms)
      const [labels, ecom] = await Promise.all([
        db.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.labels).find(
          { [B.barcode]: upperSku },
          {
            projection: {
              [B.barcode]: 1,
              [B.itemCode]: 1,
              [B.itemName]: 1,
              [B.printDescription]: 1,
              [B.description]: 1,
              [B.qty]: 1,
              [B.qtyText]: 1,
              [B.status]: 1,
              [B.retailPrice]: 1,
              [B.offerPrice]: 1,
              [B.gstPercent]: 1,
              [B.uom]: 1,
              [B.uomType]: 1,
              imageUrl: 1,
              image: 1,
              filePath: 1,
              itemId: 1,
              businessId: 1,
              ...STOCK_AGE_PROJECTION,
            },
          }
        ).toArray(),
        db.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts).findOne(
          { publishedBarcodes: upperSku, isPublished: true, status: { $in: ["active", "Active", "ACTIVE"] } },
          {
            projection: {
              displayName: 1,
              ecommItemCode: 1,
              productType: 1,
              printDescriptionOverride: 1,
              isNewArrival: 1,
              image: 1,
              slug: 1,
            },
          }
        ),
      ]);

      const eligibleLabels = labels.filter((l) => l[B.status] === "IN_STOCK" && isLabelWithinStockAge(l));
      const label = eligibleLabels.find(hasPositiveBarcodeQuantity) || eligibleLabels[0] || labels[0];
      if (label && ecom) {
        const totalQty = eligibleLabels.reduce((sum, l) => sum + readBarcodeQuantity(l), 0);
        const mrp = Number(label[B.retailPrice]) || 0;
        const offer = Number(label[B.offerPrice]) || null;
        const sellingPrice = offer && offer > 0 && offer < mrp ? offer : mrp;

        const labelName = label[B.printDescription] || label[B.itemName] || label[B.description] || cleanSku;
        const name = labelName || ecom?.displayName || ecom?.ecommItemCode || "Woven Essence Product";
        const description = ecom?.printDescriptionOverride || label[B.printDescription] || label[B.description] || name;

        const primaryImage = resolvePrimaryProductImage(cleanSku, label, ecom?.image);
        const uom = label[B.uom] || label[B.uomType] || "Pc";
        const uomType = label[B.uomType] || label[B.uom] || "PC";
        const slugName = (ecom?.displayName || ecom?.ecommItemCode || "product").toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const storedSlug = typeof ecom?.slug === "string" ? ecom.slug.trim() : "";
        const slug = storedSlug || `${slugName}-${cleanSku.toLowerCase()}`.replace(/^-+|-+$/g, "");

        const product: Product = {
          id: String(ecom?._id || label._id),
          sku: String(label[B.barcode] || cleanSku),
          barcode: String(label[B.barcode] || cleanSku),
          name,
          description,
          printDescription: label[B.printDescription] || undefined,
          category: ecom?.productType || label[B.itemName] || "Sarees",
          subCategory: ecom?.productType || label[B.itemName] || "Sarees",
          uom,
          uomType,
          slug,
          pricing: {
            mrp,
            sellingPrice,
            discountPercent: mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0,
            gstPercent: Number(label[B.gstPercent]) || 5,
            currency: "INR",
          },
          stock: {
            qty: totalQty,
            status: totalQty <= 0 ? "out_of_stock" : totalQty <= 3 ? "low_stock" : "in_stock",
          },
          images: primaryImage ? [primaryImage] : [],
          source: "erp",
          isActive: totalQty > 0,
          isNewArrival: Boolean(ecom?.isNewArrival),
          occasion: [],
          blouseIncluded: false,
          dimensions: {},
          tags: [],
        };

        const hydrated = await this.verifyVisibleWithImages(await this.hydrate([product]));
        return hydrated[0] ?? null;
      }

      // 2. Fallback: Try parent ecommerceproduct directly
      const fallbackEcom = ecom ?? (await db.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts).findOne({
        isPublished: true,
        status: { $in: ["active", "Active", "ACTIVE"] },
        $or: [
          { publishedBarcodes: upperSku },
          { barcode: upperSku, publishedBarcodes: { $exists: false } },
          { ecommItemCode: upperSku },
        ],
      }));

      if (fallbackEcom) {
        const barcodes = Array.isArray(fallbackEcom.publishedBarcodes)
          ? (fallbackEcom.publishedBarcodes as string[])
          : (fallbackEcom.isPublished && fallbackEcom.barcode ? [String(fallbackEcom.barcode)] : []);

        if (barcodes.length === 0) return null;

        const rawInStockLabels = await db.collection(ERP_BARCODE_COLLECTIONS.labels).find(
          { [B.barcode]: { $in: barcodes }, [B.status]: "IN_STOCK" },
          {
            projection: {
              [B.barcode]: 1,
              [B.qty]: 1,
              [B.retailPrice]: 1,
              [B.offerPrice]: 1,
              [B.printDescription]: 1,
              [B.itemName]: 1,
              [B.description]: 1,
              [B.uom]: 1,
              [B.uomType]: 1,
              imageUrl: 1,
              image: 1,
              filePath: 1,
              ...STOCK_AGE_PROJECTION,
            },
            limit: 20,
          }
        ).toArray();

        const inStockLabels = rawInStockLabels.filter((l) => isLabelWithinStockAge(l));

        const specificLabel = inStockLabels.find((l) => String(l[B.barcode]).toUpperCase() === upperSku);
        const totalQty = specificLabel
          ? readBarcodeQuantity(specificLabel)
          : inStockLabels.reduce((sum, label) => sum + readBarcodeQuantity(label), 0);

        const targetLabel = specificLabel || inStockLabels.find((l) => l[B.retailPrice]) || inStockLabels[0];
        const mrp = (targetLabel && Number(targetLabel[B.retailPrice])) || Number(fallbackEcom.barcodePriceOverride) || 0;
        const offer: number | null = targetLabel && Number(targetLabel[B.offerPrice]) ? Number(targetLabel[B.offerPrice]) : null;
        const sellingPrice = offer && offer > 0 && offer < mrp ? offer : mrp;

        const primaryImage: string | undefined = resolvePrimaryProductImage(cleanSku, targetLabel, fallbackEcom.image);
        const uom = targetLabel?.[B.uom] || targetLabel?.[B.uomType] || "Pc";
        const uomType = targetLabel?.[B.uomType] || targetLabel?.[B.uom] || "PC";

        const slugName = (fallbackEcom.displayName || fallbackEcom.ecommItemCode || "product").toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const storedSlug = typeof fallbackEcom.slug === "string" ? fallbackEcom.slug.trim() : "";
        const slug = storedSlug || `${slugName}-${cleanSku.toLowerCase()}`.replace(/^-+|-+$/g, "");

        const labelName = targetLabel?.[B.printDescription] || targetLabel?.[B.itemName] || targetLabel?.[B.description];
        const name = labelName || fallbackEcom.displayName || fallbackEcom.ecommItemCode || "Woven Essence Product";
        const description = fallbackEcom.printDescriptionOverride || targetLabel?.[B.printDescription] || targetLabel?.[B.description] || fallbackEcom.displayName || "";

        const product: Product = {
          id: String(fallbackEcom._id),
          sku: cleanSku,
          barcode: cleanSku,
          name,
          description,
          printDescription: targetLabel?.[B.printDescription] || undefined,
          category: fallbackEcom.productType || "Sarees",
          subCategory: fallbackEcom.productType,
          uom,
          uomType,
          slug,
          pricing: {
            mrp,
            sellingPrice,
            discountPercent: mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0,
            gstPercent: Number(targetLabel?.[B.gstPercent]) || 5,
            currency: "INR",
          },
          stock: {
            qty: totalQty,
            status: totalQty <= 0 ? "out_of_stock" : totalQty <= 3 ? "low_stock" : "in_stock",
          },
          images: primaryImage ? [primaryImage] : [],
          source: "erp",
          isActive: totalQty > 0,
          isNewArrival: Boolean(fallbackEcom.isNewArrival),
          occasion: [],
          blouseIncluded: false,
          dimensions: {},
          tags: [],
        };

        const hydrated = await this.verifyVisibleWithImages(await this.hydrate([product]));
        return hydrated[0] ?? null;
      }

      return null;
    };

    if (options?.skipCache) {
      return fetchFresh();
    }
    return cached(`erp:sku:${upperSku}`, 60_000, fetchFresh);
  }

  private async erpGetBySkus(skus: string[], options?: { skipCache?: boolean }): Promise<Product[]> {
    if (!skus.length) return [];
    const upperSkus = [...new Set(skus.map((s) => String(s).trim().toUpperCase()).filter(Boolean))];
    const fetchFresh = async () => {
      const conn = await this.conn();
      if (!conn.db) return [];
      const db = conn.db;

      // 1. Batched indexed query for all barcodeLabels at once (~40-60ms)
      const labels = await db.collection(ERP_BARCODE_COLLECTIONS.labels).find(
        { [B.barcode]: { $in: upperSkus } },
        {
          projection: {
            [B.barcode]: 1,
            [B.itemCode]: 1,
            [B.itemName]: 1,
            [B.printDescription]: 1,
            [B.description]: 1,
            [B.qty]: 1,
            [B.qtyText]: 1,
            [B.status]: 1,
            [B.retailPrice]: 1,
            [B.offerPrice]: 1,
            [B.gstPercent]: 1,
            [B.uom]: 1,
            [B.uomType]: 1,
            imageUrl: 1,
            image: 1,
            filePath: 1,
            itemId: 1,
            businessId: 1,
            ...STOCK_AGE_PROJECTION,
          },
        }
      ).toArray();

      const labelsByBarcode = new Map<string, AnyDoc[]>();
      for (const l of labels) {
        const b = String(l[B.barcode] ?? "").toUpperCase();
        if (!labelsByBarcode.has(b)) labelsByBarcode.set(b, []);
        labelsByBarcode.get(b)!.push(l);
      }

      // 2. Batched indexed query for parent ecommerceProducts at once (~40ms)
      const ecoms = await db.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts).find(
        {
          isPublished: true,
          status: { $in: ["active", "Active", "ACTIVE"] },
          $or: [
            { publishedBarcodes: { $in: upperSkus } },
            { barcode: { $in: upperSkus }, publishedBarcodes: { $exists: false } },
            { ecommItemCode: { $in: upperSkus } },
          ],
        },
        {
          projection: {
            displayName: 1,
            ecommItemCode: 1,
            productType: 1,
            printDescriptionOverride: 1,
            isNewArrival: 1,
            publishedBarcodes: 1,
            barcode: 1,
            image: 1,
            slug: 1,
          },
        }
      ).toArray();

      const ecomByBarcode = new Map<string, AnyDoc>();
      for (const e of ecoms) {
        const bList = Array.isArray(e.publishedBarcodes)
          ? (e.publishedBarcodes as string[])
          : (e.isPublished && e.barcode ? [String(e.barcode)] : []);
        for (const b of bList) {
          ecomByBarcode.set(String(b).toUpperCase(), e);
        }
        if (e.ecommItemCode) ecomByBarcode.set(String(e.ecommItemCode).toUpperCase(), e);
      }

      const products: Product[] = [];
      for (const sku of skus) {
        const upper = sku.trim().toUpperCase();
        const bLabels = labelsByBarcode.get(upper) ?? [];
        const ecom = ecomByBarcode.get(upper);
        if (!bLabels.length || !ecom) {
          const fallback = await this.erpGetBySku(sku, options);
          if (fallback) products.push(fallback);
          continue;
        }

        const eligibleLabels = bLabels.filter((l) => l[B.status] === "IN_STOCK" && isLabelWithinStockAge(l));
        const label = eligibleLabels.find(hasPositiveBarcodeQuantity) || eligibleLabels[0] || bLabels[0];
        const totalQty = eligibleLabels.reduce((sum, l) => sum + readBarcodeQuantity(l), 0);

        const mrp = (label && Number(label[B.retailPrice])) || Number(ecom?.barcodePriceOverride) || 0;
        const offer = label && Number(label[B.offerPrice]) ? Number(label[B.offerPrice]) : null;
        const sellingPrice = offer && offer > 0 && offer < mrp ? offer : mrp;

        const labelName = label?.[B.printDescription] || label?.[B.itemName] || label?.[B.description];
        const name = labelName || ecom?.displayName || ecom?.ecommItemCode || sku;
        const description = ecom?.printDescriptionOverride || label?.[B.printDescription] || label?.[B.description] || name;

        const primaryImage = resolvePrimaryProductImage(sku, label, ecom?.image);
        const uom = label?.[B.uom] || label?.[B.uomType] || "Pc";
        const uomType = label?.[B.uomType] || label?.[B.uom] || "PC";
        const slugName = (ecom?.displayName || ecom?.ecommItemCode || "product").toLowerCase().replace(/[^a-z0-9]+/g, "-");
        const storedSlug = typeof ecom?.slug === "string" ? ecom.slug.trim() : "";
        const slug = storedSlug || `${slugName}-${sku.toLowerCase()}`.replace(/^-+|-+$/g, "");

        products.push({
          id: String(ecom?._id || label?._id || sku),
          sku,
          barcode: sku,
          name,
          description,
          printDescription: label?.[B.printDescription] || undefined,
          category: ecom?.productType || label?.[B.itemName] || "Sarees",
          subCategory: ecom?.productType || label?.[B.itemName] || "Sarees",
          uom,
          uomType,
          slug,
          pricing: {
            mrp,
            sellingPrice,
            discountPercent: mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0,
            gstPercent: Number(label?.[B.gstPercent]) || 5,
            currency: "INR",
          },
          stock: {
            qty: totalQty,
            status: totalQty <= 0 ? "out_of_stock" : totalQty <= 3 ? "low_stock" : "in_stock",
          },
          images: primaryImage ? [primaryImage] : [],
          source: "erp",
          isActive: totalQty > 0,
          isNewArrival: Boolean(ecom?.isNewArrival),
          occasion: [],
          blouseIncluded: false,
          dimensions: {},
          tags: [],
        });
      }



      return this.verifyVisibleWithImages(await this.hydrate(products));
    };

    if (options?.skipCache) {
      return fetchFresh();
    }
    return cached(`erp:skus:${upperSkus.sort().join(",")}`, 60_000, fetchFresh);
  }

  private async erpGetBySlug(slug: string, options?: { skipCache?: boolean }): Promise<Product | null> {
    if (!slug) return null;
    const fetchFresh = async () => {
      // Check ProductWebMeta first
      const Meta = await this.Meta();
      const meta = (await Meta.findOne({ slug }).lean()) as ProductWebMetaDoc | null;
      if (meta?.sku) {
        return this.erpGetBySku(meta.sku, options);
      }

      // Try candidate SKUs derived from slug
      for (const candidate of skuCandidatesFromSlug(slug)) {
        const prod = await this.erpGetBySku(candidate, options);
        if (prod) return prod;
      }

      // Try finding by slug on ecommerceproduct directly
      const conn = await this.conn();
      if (conn.db) {
        const ecom = await conn.db.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts).findOne({
          slug,
          isPublished: true,
          status: { $in: ["active", "Active", "ACTIVE"] },
        });
        if (ecom) {
          const sku = String(ecom.barcode || ecom.ecommItemCode || "");
          if (sku) return this.erpGetBySku(sku, options);
        }
      }

      return null;
    };

    if (options?.skipCache) {
      return fetchFresh();
    }
    return cached(`erp:slug:${slug}`, 60_000, fetchFresh);
  }

  /* ---------- public API ---------- */

  async list(params: ProductListParams): Promise<Paginated<ProductCard>> {
    if (await this.isErpMode()) {
      let result: Paginated<ProductCard>;
      if (!params.q?.trim()) {
        const cacheKey = `erp:list:${params.category ?? "all"}:${params.page ?? 1}:${params.limit ?? 24}:${params.sort ?? "default"}:${params.inStock ? 1 : 0}:${params.priceMin ?? ""}:${params.priceMax ?? ""}:${JSON.stringify(params.filters ?? {})}`;
        result = await cached(cacheKey, 60_000, () => this.erpList(params));
      } else {
        result = await this.erpList(params);
      }
      const items = params.inStock ? await this.withProductCardViews(result.items) : result.items;
      return { ...result, items: await this.withBarcodePrintDescriptions(items) };
    }

    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, params.limit ?? 24));
    const match = await this.fullMatch(params);
    if (!match) return { items: [], total: 0, page, limit, pages: 1 };

    const M = await this.M();
    const [docs, total] = await Promise.all([
      M.find(match)
        .sort(productSort(params.sort ?? "featured"))
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<AnyDoc[]>(),
      M.countDocuments(match),
    ]);

    // If mock collection returned 0 but query exists, fallback to ERP catalog check
    if (total === 0 && params.q?.trim()) {
      const erpResult = await this.erpList(params);
      if (erpResult.total > 0) {
        const items = params.inStock ? await this.withProductCardViews(erpResult.items) : erpResult.items;
        return { ...erpResult, items: await this.withBarcodePrintDescriptions(items) };
      }
    }

    const products = await this.hydrate(docs);
    const items = products.map(toProductCard);
    return {
      items: await this.withBarcodePrintDescriptions(
        params.inStock ? await this.withProductCardViews(items) : items,
      ),
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async facets(params: ProductListParams): Promise<ProductFacets> {
    if (await this.isErpMode()) {
      return this.erpFacets(params);
    }

    const empty: ProductFacets = {
      groups: [],
      price: { min: 0, max: 0 },
      availability: { inStock: 0, outOfStock: 0 },
      discount: [],
      total: 0,
    };
    const base = await this.baseMatch(params);
    if (!base) return empty;

    const facetStage: Record<string, any[]> = {};
    for (const key of FILTER_KEYS) {
      const field = PRODUCT_FILTER_FIELDS[key];
      facetStage[key] = [
        { $match: this.facetMatch(params, key) },
        { $project: { v: { $cond: [{ $isArray: `$${field}` }, `$${field}`, [`$${field}`]] } } },
        { $unwind: "$v" },
        { $match: { v: { $nin: [null, ""] } } },
        { $group: { _id: "$v", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 80 },
      ];
    }
    const all = this.facetMatch(params);
    facetStage.price = [
      { $match: all },
      { $group: { _id: null, min: { $min: `$${P.sellingPrice}` }, max: { $max: `$${P.sellingPrice}` } } },
    ];
    facetStage.availability = [
      { $match: all },
      { $group: { _id: { $gt: [{ $ifNull: [`$${P.stockQty}`, 0] }, 0] }, count: { $sum: 1 } } },
    ];
    facetStage.discount = [
      { $match: all },
      { $project: { d: { $ifNull: [`$${P.discountPercent}`, 0] } } },
      {
        $group: {
          _id: null,
          ...Object.fromEntries(
            DISCOUNT_BUCKETS.map((b) => [`d${b}`, { $sum: { $cond: [{ $gte: ["$d", b] }, 1, 0] } }]),
          ),
        },
      },
    ];
    facetStage.total = [{ $match: all }, { $count: "n" }];

    const M = await this.M();
    const [res] = await M.aggregate([{ $match: base }, { $facet: facetStage }]);
    if (!res || !res.total?.[0]?.n) {
      if (params.q?.trim()) return this.erpFacets(params);
      if (!res) return empty;
    }

    const groups: FacetGroup[] = FILTER_KEYS.map((key) => ({
      key,
      label: FACET_LABELS[key],
      options: (res[key] as { _id: string; count: number }[]).map((o) => ({
        value: String(o._id),
        label: String(o._id),
        count: o.count,
        swatch: key === "color" ? SWATCHES[String(o._id).toLowerCase()] ?? "#CCC5B5" : undefined,
      })),
    })).filter((g) => g.options.length > 0);

    const price = res.price?.[0] ?? { min: 0, max: 0 };
    const availability = { inStock: 0, outOfStock: 0 };
    for (const a of res.availability as { _id: boolean; count: number }[]) {
      if (a._id) availability.inStock += a.count;
      else availability.outOfStock += a.count;
    }
    const d = res.discount?.[0] ?? {};
    return {
      groups,
      price: { min: price.min ?? 0, max: price.max ?? 0 },
      availability,
      discount: DISCOUNT_BUCKETS.map((b) => ({ minPercent: b, count: d[`d${b}`] ?? 0 })).filter((x) => x.count > 0),
      total: res.total?.[0]?.n ?? 0,
    };
  }

  async getBySlug(slug: string, options?: { skipCache?: boolean }): Promise<Product | null> {
    if (await this.isErpMode()) {
      return this.erpGetBySlug(slug, options);
    }

    const Meta = await this.Meta();
    const meta = (await Meta.findOne({ slug }).lean()) as ProductWebMetaDoc | null;
    const M = await this.M();
    if (meta?.sku) {
      const doc = await M.findOne({ ...ACTIVE_PRODUCT_QUERY, [P.sku]: meta.sku }).lean<AnyDoc>();
      if (doc) return (await this.hydrate([doc]))[0];
      return this.erpGetBySku(meta.sku, options);
    }
    // Fallback: the SKU is encoded at the tail of the derived slug.
    for (const candidate of skuCandidatesFromSlug(slug)) {
      const doc = await M.findOne({
        ...ACTIVE_PRODUCT_QUERY,
        [P.sku]: new RegExp(`^${escapeRegex(candidate)}$`, "i"),
      }).lean<AnyDoc>();
      if (doc) return (await this.hydrate([doc]))[0];
    }

    return this.erpGetBySlug(slug, options);
  }

  async getBySku(sku: string, options?: { skipCache?: boolean }): Promise<Product | null> {
    if (await this.isErpMode()) {
      return this.erpGetBySku(sku, options);
    }

    const M = await this.M();
    const doc = await M.findOne({ [P.sku]: sku }).lean<AnyDoc>();
    if (doc) return (await this.hydrate([doc]))[0];
    return this.erpGetBySku(sku, options);
  }

  async getBySkus(skus: string[], options?: { skipCache?: boolean }): Promise<Product[]> {
    if (!skus.length) return [];
    if (await this.isErpMode()) {
      return this.erpGetBySkus(skus, options);
    }

    const M = await this.M();
    const docs = await M.find({ [P.sku]: { $in: skus } }).lean<AnyDoc[]>();
    const products = await this.hydrate(docs);
    const order = new Map(skus.map((s, i) => [s, i]));
    const foundSkus = new Set(products.map((p) => p.sku));
    const missingSkus = skus.filter((sku) => !foundSkus.has(sku));

    if (missingSkus.length) {
      const fallbackItems = await this.erpGetBySkus(missingSkus, options);
      products.push(...fallbackItems);
    }

    return products.sort((a, b) => (order.get(a.sku) ?? 0) - (order.get(b.sku) ?? 0));
  }

  async search(q: string, limit = 8): Promise<ProductCard[]> {
    const res = await this.list({ q, limit, sort: "featured", inStock: true });
    return res.items;
  }

  async related(product: Product, limit = 8): Promise<ProductCard[]> {
    if (await this.isErpMode()) {
      const res = await this.erpList({ category: product.category, inStock: true, limit: limit + 1 });
      const items = await this.withProductCardViews(res.items.filter((item) => item.sku !== product.sku).slice(0, limit));
      return this.withBarcodePrintDescriptions(items);
    }

    const M = await this.M();
    const or: FilterQuery<AnyDoc>[] = [];
    if (product.fabric) or.push({ [P.fabric]: product.fabric });
    if (product.motif) or.push({ [P.motif]: product.motif });
    if (product.category) or.push({ [P.category]: product.category });
    if (!or.length) return [];
    const minLength = minimumLengthForProductType(product.category);
    const docs = await M.find({
      $and: [
        ACTIVE_PRODUCT_QUERY,
        { [P.stockQty]: { $gte: minLength ?? MIN_PIECE_QUANTITY } },
        { [P.sku]: { $ne: product.sku } },
        { $or: or },
      ],
    })
      .sort(productSort("featured"))
      .limit(limit)
      .lean<AnyDoc[]>();
    return this.withProductCardViews((await this.hydrate(docs)).map(toProductCard));
  }

  async relatedForSearch(query: string, primaryItems: ProductCard[] = [], limit = 24): Promise<ProductCard[]> {
    const cleanLimit = Math.min(MAX_LIMIT, Math.max(1, limit));
    const targetCode = normalizeBarcode(query) || normalizeBarcode(primaryItems[0]?.sku);
    if (!targetCode) return [];

    const excludeSet = new Set<string>([targetCode]);
    for (const item of primaryItems) {
      const sku = normalizeBarcode(item.sku);
      if (sku) excludeSet.add(sku);
    }

    if (await this.isErpMode()) {
      return this.erpRelatedForSearch(targetCode, excludeSet, primaryItems[0], cleanLimit);
    }
    return this.mockRelatedForSearch(targetCode, excludeSet, primaryItems[0], cleanLimit);
  }

  private async erpRelatedForSearch(
    targetCode: string,
    excludeSet: Set<string>,
    primaryItem: ProductCard | undefined,
    limit: number,
  ): Promise<ProductCard[]> {
    const conn = await this.conn();
    if (!conn.db) return [];
    const db = conn.db;

    const familyPatterns = buildCodeFamilyQueryPatterns(targetCode);
    if (!familyPatterns.length) return [];

    const activeStatuses = ["active", "Active", "ACTIVE"];

    // Resolve target product metadata for attribute-based relevance scoring.
    const targetEcom = await db.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.ecommerceProducts).findOne(
      {
        isPublished: true,
        status: { $in: activeStatuses },
        $or: [
          { publishedBarcodes: targetCode },
          { barcode: targetCode, publishedBarcodes: { $exists: false } },
          { ecommItemCode: targetCode },
          { itemCode: targetCode },
        ],
      },
      { projection: { itemId: 1, ecommItemCode: 1, productType: 1, byFabric: 1, byWeave: 1, byColour: 1 } },
    );

    const targetAttrs: RelatedCodeAttributes = {
      itemId: targetEcom?.itemId != null ? String(targetEcom.itemId) : undefined,
      ecommItemCode: targetEcom?.ecommItemCode != null ? String(targetEcom.ecommItemCode) : undefined,
      productType: (targetEcom?.productType as string | undefined) ?? primaryItem?.category,
      fabric: primaryItem?.fabric,
      color: primaryItem?.color,
    };

    // Query published active ecommerceproduct records whose barcodes or item codes match the code family.
    const ecomOrClauses: AnyDoc[] = familyPatterns.flatMap((rx) => [
      { publishedBarcodes: rx },
      { barcode: rx },
      { ecommItemCode: rx },
    ]);
    if (targetAttrs.itemId) {
      ecomOrClauses.push({ itemId: targetEcom!.itemId });
    }

    const ecomDocs = await db.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
      .find(
        {
          isPublished: true,
          status: { $in: activeStatuses },
          $or: ecomOrClauses,
        },
        {
          projection: {
            displayName: 1,
            ecommItemCode: 1,
            itemId: 1,
            productType: 1,
            barcode: 1,
            publishedBarcodes: 1,
            barcodePriceOverride: 1,
            isNewArrival: 1,
            isPublished: 1,
            image: 1,
            byFabric: 1,
            byWeave: 1,
            byColour: 1,
          },
        },
      )
      .limit(250)
      .toArray();

    // Collect and score unique candidate barcodes before querying barcodeLabel.
    const candidatesByCode = new Map<string, {
      rawBarcode: string;
      ecom: AnyDoc;
      score: number;
      numericDistance: number;
    }>();

    for (const p of ecomDocs) {
      const barcodes = Array.isArray(p.publishedBarcodes)
        ? (p.publishedBarcodes as string[])
        : (p.isPublished && p.barcode ? [String(p.barcode)] : []);

      const candAttrs: RelatedCodeAttributes = {
        itemId: p.itemId != null ? String(p.itemId) : undefined,
        ecommItemCode: p.ecommItemCode != null ? String(p.ecommItemCode) : undefined,
        productType: typeof p.productType === "string" ? p.productType : undefined,
      };

      for (const rawBarcode of barcodes) {
        const code = normalizeBarcode(rawBarcode);
        if (!code || excludeSet.has(code)) continue;

        const scored = scoreRelatedCodeCandidate(targetCode, code, targetAttrs, candAttrs);
        if (!scored) continue;

        const existing = candidatesByCode.get(code);
        if (!existing || scored.score > existing.score) {
          candidatesByCode.set(code, {
            rawBarcode: String(rawBarcode).trim(),
            ecom: p,
            score: scored.score,
            numericDistance: scored.numericDistance,
          });
        }
      }
    }

    if (!candidatesByCode.size) return [];

    // Cap the barcodeLabel lookup pool to top-scoring candidates while leaving headroom for out-of-stock SKUs.
    const rankedCandidates = [...candidatesByCode.values()]
      .sort((a, b) =>
        b.score - a.score
        || a.numericDistance - b.numericDistance
        || a.rawBarcode.localeCompare(b.rawBarcode),
      )
      .slice(0, Math.max(limit * 12, 300));

    const lookupBarcodes = [...new Set(rankedCandidates.flatMap((c) => [c.rawBarcode, c.rawBarcode.toUpperCase()]))];
    const CHUNK_SIZE = 500;
    const chunks: string[][] = [];
    for (let i = 0; i < lookupBarcodes.length; i += CHUNK_SIZE) {
      chunks.push(lookupBarcodes.slice(i, i + CHUNK_SIZE));
    }

    const inStockLabels = (
      await Promise.all(
        chunks.map((chunk) =>
          db.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.labels).find(
            {
              $and: [
                {
                  [B.barcode]: { $in: chunk },
                  [B.status]: "IN_STOCK",
                },
                withinStockAgeMatch(),
              ],
            },
            {
              projection: {
                [B.barcode]: 1,
                [B.qty]: 1,
                [B.qtyText]: 1,
                [B.retailPrice]: 1,
                [B.offerPrice]: 1,
                [B.uom]: 1,
                [B.uomType]: 1,
                // the card's description line, same source as the main search result
                [B.printDescription]: 1,
                imageUrl: 1,
                image: 1,
                filePath: 1,
                ...STOCK_AGE_PROJECTION,
              },
            },
          ).toArray(),
        ),
      )
    ).flat();

    const labelsByBarcode = new Map<string, AnyDoc[]>();
    for (const label of inStockLabels) {
      if (!isLabelWithinStockAge(label)) continue;
      const code = normalizeBarcode(String(label[B.barcode] ?? ""));
      if (!code) continue;
      let list = labelsByBarcode.get(code);
      if (!list) {
        list = [];
        labelsByBarcode.set(code, list);
      }
      list.push(label);
    }

    const items: ProductCard[] = [];
    for (const candidate of rankedCandidates) {
      const code = normalizeBarcode(candidate.rawBarcode);
      const labels = labelsByBarcode.get(code) ?? [];
      const qty = labels.reduce((sum, label) => sum + readBarcodeQuantity(label), 0);
      const minLength = minimumLengthForProductType(candidate.ecom.productType);
      if (qty < MIN_PIECE_QUANTITY || (minLength != null && qty < minLength)) continue;

      const firstLabel = labels[0];
      const p = candidate.ecom;
      const mrp = (firstLabel && Number(firstLabel[B.retailPrice])) || Number(p.barcodePriceOverride) || 0;
      const offer = firstLabel && Number(firstLabel[B.offerPrice]) ? Number(firstLabel[B.offerPrice]) : null;
      const sellingPrice = offer && offer > 0 && offer < mrp ? offer : mrp;

      const primaryImage = resolvePrimaryProductImage(candidate.rawBarcode, firstLabel, p.image);
      const uom = firstLabel?.[B.uom] || firstLabel?.[B.uomType] || "Pc";
      const uomType = firstLabel?.[B.uomType] || firstLabel?.[B.uom] || "PC";
      const displayName = p.displayName || p.ecommItemCode || "Woven Essence Product";
      const slugName = String(displayName).toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const slug = `${slugName}-${candidate.rawBarcode.toLowerCase()}`.replace(/^-+|-+$/g, "");

      items.push({
        id: firstLabel ? String(firstLabel._id) : `${String(p._id)}-${candidate.rawBarcode}`,
        sku: candidate.rawBarcode,
        name: displayName,
        category: p.productType || "Sarees",
        subCategory: p.productType,
        uom,
        uomType,
        slug,
        pricing: {
          mrp,
          sellingPrice,
          discountPercent: mrp > sellingPrice ? Math.round(((mrp - sellingPrice) / mrp) * 100) : 0,
          gstPercent: 5,
          currency: "INR",
        },
        stock: {
          qty,
          status: qty <= 0 ? "out_of_stock" : qty <= 3 ? "low_stock" : "in_stock",
        },
        images: primaryImage ? [primaryImage] : [],
        // Admin overrides and imported descriptions still replace this in finalizeCards.
        printDescription: labels.map((label) => String(label[B.printDescription] ?? "").trim()).find(Boolean) || undefined,
        source: "erp",
        isNewArrival: isNewArrivalSeriesCode(candidate.rawBarcode),
      });

      if (items.length >= limit) break;
    }

      const hydrated = await this.finalizeCards(items);
      return hydrated.slice(0, limit);
  }

  private async mockRelatedForSearch(
    targetCode: string,
    excludeSet: Set<string>,
    primaryItem: ProductCard | undefined,
    limit: number,
  ): Promise<ProductCard[]> {
    const familyPatterns = buildCodeFamilyQueryPatterns(targetCode);
    if (!familyPatterns.length) return [];

    const M = await this.M();
    const orClauses: FilterQuery<AnyDoc>[] = familyPatterns.flatMap((rx) => [
      { [P.sku]: rx },
      { [P.barcode]: rx },
    ]);
    const docs = await M.find({
      $and: [
        ACTIVE_PRODUCT_QUERY,
        { [P.stockQty]: { $gt: 0 } },
        { $or: orClauses },
      ],
    })
      .limit(250)
      .lean<AnyDoc[]>();

    if (!docs.length) return [];

    const products = await this.hydrate(docs);
    const targetProduct = products.find((p) => normalizeBarcode(p.sku) === targetCode);
    const targetAttrs: RelatedCodeAttributes = {
      category: primaryItem?.category || targetProduct?.category,
      fabric: primaryItem?.fabric || targetProduct?.fabric,
      weave: targetProduct?.weave,
      color: primaryItem?.color || targetProduct?.color,
    };

    const scored: { card: ProductCard; score: number; numericDistance: number }[] = [];
    const seenSkus = new Set<string>();

    for (const product of products) {
      const sku = normalizeBarcode(product.sku);
      if (!sku || excludeSet.has(sku) || seenSkus.has(sku)) continue;

      const res = scoreRelatedCodeCandidate(targetCode, sku, targetAttrs, {
        category: product.category,
        fabric: product.fabric,
        weave: product.weave,
        color: product.color,
      });
      if (!res) continue;

      seenSkus.add(sku);
      scored.push({
        card: toProductCard(product),
        score: res.score,
        numericDistance: res.numericDistance,
      });
    }

    scored.sort((a, b) =>
      b.score - a.score
      || a.numericDistance - b.numericDistance
      || a.card.sku.localeCompare(b.card.sku),
    );

    return this.withProductCardViews(scored.slice(0, limit).map((entry) => entry.card));
  }

  async distinctValues(key: FilterKey, categorySlug?: string): Promise<string[]> {
    const conn = await this.conn();
    if (conn.db && (await this.isErpMode())) {
      try {
        const collName = `by${key.toLowerCase()}`;
        const items = await conn.db.collection(collName).find({ isActive: { $ne: false } }).toArray();
        if (items.length) {
          return items.map((i) => String(i.name ?? "")).filter(Boolean).sort();
        }
      } catch {
        // fallback
      }
    }

    const base = await this.baseMatch({ category: categorySlug });
    if (!base) return [];
    const M = await this.M();
    const values = await M.distinct(PRODUCT_FILTER_FIELDS[key], base);
    return values.map((v: unknown) => String(v)).filter(Boolean).sort();
  }

  async stockSummary(lowStockThreshold = this.lowStockThreshold) {
    const conn = await this.conn();
    if (conn.db && (await this.isErpMode())) {
      const [row] = await conn.db.collection(ERP_BARCODE_COLLECTIONS.labels).aggregate([
        { $match: { businessId: DEFAULT_BUSINESS_ID } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            outOfStock: { $sum: { $cond: [{ $or: [{ $ne: ["$status", "IN_STOCK"] }, { $lte: [{ $ifNull: ["$qtyNum", 0] }, 0] }] }, 1, 0] } },
            lowStock: { $sum: { $cond: [{ $and: [{ $eq: ["$status", "IN_STOCK"] }, { $gt: [{ $ifNull: ["$qtyNum", 0] }, 0] }, { $lte: [{ $ifNull: ["$qtyNum", 0] }, lowStockThreshold] }] }, 1, 0] } },
          },
        },
      ]).toArray();
      const total = row?.total ?? 0;
      const outOfStock = row?.outOfStock ?? 0;
      const lowStock = row?.lowStock ?? 0;
      return { total, inStock: total - outOfStock, lowStock, outOfStock };
    }

    const M = await this.M();
    const [row] = await M.aggregate([
      { $match: ACTIVE_PRODUCT_QUERY },
      { $project: { q: { $ifNull: [`$${P.stockQty}`, 0] } } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          outOfStock: { $sum: { $cond: [{ $lte: ["$q", 0] }, 1, 0] } },
          lowStock: { $sum: { $cond: [{ $and: [{ $gt: ["$q", 0] }, { $lte: ["$q", lowStockThreshold] }] }, 1, 0] } },
        },
      },
    ]);
    const total = row?.total ?? 0;
    const outOfStock = row?.outOfStock ?? 0;
    const lowStock = row?.lowStock ?? 0;
    return { total, inStock: total - outOfStock, lowStock, outOfStock };
  }
}
