import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "@/lib/cache";

const {
  getLabelIdsForProductTypes,
  getProductTypeClassifications,
  getProductTypeSubgroups,
  getLabelIdsForProductGroups,
  facets,
  list,
  getErpConnection,
  loadErpEcommerceCatalogs,
  getProductViewCounts,
} = vi.hoisted(() => ({
  getLabelIdsForProductTypes: vi.fn(),
  getProductTypeClassifications: vi.fn(),
  getProductTypeSubgroups: vi.fn(),
  getLabelIdsForProductGroups: vi.fn(),
  facets: vi.fn(),
  list: vi.fn(),
  getErpConnection: vi.fn(),
  loadErpEcommerceCatalogs: vi.fn(),
  getProductViewCounts: vi.fn(),
}));

vi.mock("@/repositories", () => ({
  getBarcodeLabels: () => ({
    getLabelIdsForProductTypes,
    getProductTypeClassifications,
    getProductTypeSubgroups,
    getLabelIdsForProductGroups,
    facets,
    list,
  }),
}));

vi.mock("@/lib/db", () => ({ getErpConnection, getWebConnection: vi.fn(), redactMongoUri: (value: string) => value }));
vi.mock("@/lib/product-views", () => ({ getProductViewCounts }));
vi.mock("@/lib/product-print-descriptions", () => ({ getImportedPrintDescriptions: async () => new Map() }));

vi.mock("@/lib/env", () => ({
  env: {
    ERP_IMAGE_BASE: undefined,
    ERP_IMAGE_SPACES_HOSTS: ["templeimg.blr1.digitaloceanspaces.com"],
    DO_SPACES_KEY: undefined,
    DO_SPACES_SECRET: undefined,
  },
}));

vi.mock("@/lib/admin/erp-ecommerce-catalog", () => ({
  erpEcommerceKey: (itemId: string, businessId: string) => itemId && businessId ? `${itemId}:${businessId}` : undefined,
  loadErpEcommerceCatalogs,
}));

let productMetaDocs: Record<string, unknown>[] = [];
let productImageExclusionDocs: Record<string, unknown>[] = [];

vi.mock("@/models/web/content.models", () => ({
  ProductWebMetaModel: () => ({
    find: (filter?: { isActive?: boolean }) => {
      const docs = filter?.isActive === false ? [] : productMetaDocs;
      return {
        select: () => ({ lean: async () => docs }),
        lean: async () => docs,
      };
    },
  }),
  ProductImageExclusionModel: () => ({
    find: () => ({
      select: () => ({ lean: async () => productImageExclusionDocs }),
    }),
  }),
}));

const {
  getBarcodeImageCatalog,
  getBarcodeImageFilterOptions,
  getBarcodeImageSeries,
} = await import("@/lib/barcode-image-series");

function mockImageAvailability(availableUrlParts: string[] = []) {
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    const available = availableUrlParts.some((part) => url.includes(part));
    return new Response(null, {
      status: available ? 206 : 404,
      headers: { "content-type": "image/jpeg" },
    });
  }));
}

describe("getBarcodeImageCatalog", () => {
  let erpConnection: { db: { collection: ReturnType<typeof vi.fn> } };
  let productTypeDocs: Record<string, unknown>[];

  beforeEach(() => {
    // The ERP metadata cache is process-wide; each case must start from a cold cache.
    clearCache();
    getLabelIdsForProductTypes.mockReset();
    getLabelIdsForProductGroups.mockReset().mockResolvedValue(["group-label"]);
    list.mockReset();
    productMetaDocs = [];
    productImageExclusionDocs = [];
    productTypeDocs = [{
      value: "SAREES",
      ecommerceSlug: "sarees",
      businessId: "business-1",
      filterConfig: [
        { key: "byWeave", displayLabel: "Weave", selectionMode: "multiple" },
        { key: "byFabric", displayLabel: "Fabric", isVisible: false },
      ],
    }, {
      value: "FABRICS",
      ecommerceSlug: "fabrics",
      businessId: "business-1",
    }];
    erpConnection = {
      db: {
        collection: vi.fn((name: string) => ({
          find: () => ({
            toArray: async () => name === "producttypes" ? productTypeDocs : [],
          }),
        })),
      },
    };
    getErpConnection.mockReset().mockResolvedValue(erpConnection);
    loadErpEcommerceCatalogs.mockReset().mockResolvedValue(new Map());
    getProductViewCounts.mockReset().mockImplementation(async (skus: string[]) => new Map(skus.map((sku) => [sku, 100])));
    getLabelIdsForProductTypes.mockResolvedValue(["category-label"]);
    getProductTypeClassifications.mockResolvedValue({ weave: [{ value: "Brocade", label: "Brocade", count: 2 }], fabric: [] });
    getProductTypeSubgroups.mockResolvedValue([]);
    facets.mockResolvedValue({ status: [], group: [], business: [], uomType: [], total: 0 });
    list.mockResolvedValue({ items: [], total: 0, page: 1, limit: 48, pages: 0, skipped: 0 });
    const imageProbe = (globalThis as typeof globalThis & {
      __erpImageProbe?: { cache: Map<string, unknown>; inflight: Map<string, unknown>; hostDownUntil: Map<string, number> };
    }).__erpImageProbe;
    imageProbe?.cache.clear();
    imageProbe?.hostDownUntil.clear();
    // Photo checks never leave the test: barcode photos are missing unless a test says otherwise.
    mockImageAvailability();
  });

  it("searches e-commerce item codes and requests only available barcode labels", async () => {
    getLabelIdsForProductTypes
      .mockResolvedValueOnce(["category-label"])
      .mockResolvedValueOnce(["matched-ecommerce-label"]);

    await getBarcodeImageCatalog("sarees", 1, { q: "ITEM 10A2312" });

    expect(getLabelIdsForProductTypes).toHaveBeenNthCalledWith(1, ["SAREES"], undefined, undefined, undefined, "business-1");
    expect(getLabelIdsForProductTypes).toHaveBeenNthCalledWith(2, ["SAREES"], undefined, "ITEM 10A2312", undefined, "business-1");
    expect(list).toHaveBeenCalledWith({
      labelIds: ["matched-ecommerce-label"],
      excludedBarcodes: [],
      availableOnly: true,
      resolveImages: true,
      group: undefined,
      business: undefined,
      status: undefined,
      uomType: undefined,
      q: undefined,
      page: 1,
      limit: 48,
    });

  });

  it("applies positive-stock and greater-than-4.5m rules to exact fabric barcode searches", async () => {
    await getBarcodeImageCatalog("fabrics", 1, { q: "4A1277" });

    expect(list).toHaveBeenCalledWith(expect.objectContaining({
      barcodes: ["4A1277"],
      availableOnly: true,
      minFabricLength: 4.5,
    }));
  });

  it("uses the barcode's public image when no ERP image reference is saved", async () => {
    mockImageAvailability(["/1/1/barcodes/9A2766.jpg"]);
    list.mockResolvedValue({
      items: [{
        id: "label-9a2766",
        barcode: "9A2766",
        itemId: "item-9a2766",
        businessId: "business-1",
      }],
      total: 1,
      page: 1,
      limit: 1,
      pages: 1,
      skipped: 0,
    });

    const result = await getBarcodeImageCatalog("sarees", 1, { q: "9A2766" });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].image).toBe(
      "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/9A2766.jpg",
    );
  });

  it("filters a category using the matching ERP e-commerce classification", async () => {
    await getBarcodeImageCatalog("sarees", 1, { weave: "Brocade" });

    expect(getLabelIdsForProductTypes).toHaveBeenCalledWith(
      ["SAREES"],
      undefined,
      undefined,
      { weave: "Brocade" },
      "business-1",
    );
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ labelIds: ["category-label"] }));
  });

  it("applies a selected dynamic filter only to the Fabrics product-type scope", async () => {
    productTypeDocs = [
      {
        value: "FABRICS",
        ecommerceSlug: "fabrics",
        businessId: "business-1",
        filterConfig: [{ key: "byFabrics", displayLabel: "By Fabrics", field: "byFabrics" }],
      },
      {
        value: "SAREES",
        ecommerceSlug: "sarees",
        businessId: "business-1",
      },
    ];

    await getBarcodeImageCatalog("fabrics", 1, {
      q: "silk",
      dynamicFilters: { "filter_by-fabrics": "6b0e51ce1bb20835b538ae7f" },
    });

    const selection = [{ field: "byFabrics", value: "6b0e51ce1bb20835b538ae7f" }];
    expect(getLabelIdsForProductTypes).toHaveBeenCalledWith(
      ["FABRICS"],
      undefined,
      undefined,
      undefined,
      "business-1",
      selection,
    );
    expect(getLabelIdsForProductTypes).toHaveBeenCalledWith(
      ["FABRICS"],
      undefined,
      "silk",
      undefined,
      "business-1",
      selection,
    );
    // + one unfiltered lookup of the whole Fabrics category, used to hide products without their own photo.
    expect(getLabelIdsForProductTypes).toHaveBeenCalledTimes(3);
  });

  it("returns no products for an unknown selected dynamic filter instead of widening the listing", async () => {
    const result = await getBarcodeImageCatalog("sarees", 1, {
      dynamicFilters: { "filter_old-fabric-key": "6b0e51ce1bb20835b538ae7f" },
    });

    expect(result).toMatchObject({ items: [], total: 0, page: 1, pages: 0 });
    expect(getLabelIdsForProductTypes).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });

  it("exposes only the active ERP-configured classification filters", async () => {
    const result = await getBarcodeImageFilterOptions("sarees");

    expect(result.configuredFilters).toEqual([{ key: "weave", label: "Weave", selectionMode: "multiple" }]);
    expect(result.weave).toEqual([{ value: "Brocade", label: "Brocade", count: 2 }]);
    expect(result.fabric).toBeUndefined();
    expect(getProductTypeClassifications).toHaveBeenCalledWith(["SAREES"], "business-1", [], { excludedBarcodes: [] });
  });

  it("forwards minFabricLength and excluded no-photo barcodes to classification filter counts", async () => {
    mockImageAvailability(["7A2480.jpg"]);
    productTypeDocs = [{
      value: "FABRICS",
      ecommerceSlug: "fabrics",
      businessId: "business-1",
      filterConfig: [
        { key: "byDesign", displayLabel: "By Design", selectionMode: "multiple" },
      ],
    }];
    list.mockResolvedValue({
      items: [
        { id: "label-1", barcode: "7A2480", image: "https://erp.wovenessence.in/images/7A/7A2480.jpg" },
        { id: "label-2", barcode: "7A9999" },
      ],
      total: 2,
      page: 1,
      limit: 96,
      pages: 1,
      skipped: 0,
    });

    await getBarcodeImageFilterOptions("fabrics");

    expect(getProductTypeClassifications).toHaveBeenCalledWith(
      ["FABRICS"],
      "business-1",
      ["byDesign"],
      { excludedBarcodes: ["7A9999"], minFabricLength: 4.5 },
    );
  });

  it("excludes no-photo products from category facet counts", async () => {
    list.mockResolvedValue({
      items: [{ id: "hidden-label", barcode: "8A0002" }],
      total: 1,
      page: 1,
      limit: 96,
      pages: 1,
      skipped: 0,
    });

    await getBarcodeImageFilterOptions("sarees");

    expect(facets).toHaveBeenCalledWith(expect.objectContaining({
      labelIds: ["category-label"],
      excludedBarcodes: ["8A0002"],
      availableOnly: true,
    }));
    expect(getProductTypeSubgroups).toHaveBeenCalledWith(
      ["SAREES"],
      "business-1",
      expect.objectContaining({ excludedBarcodes: ["8A0002"] }),
    );
  });

  it("ignores URL selections for filters not enabled on that ERP Product Type", async () => {
    await getBarcodeImageCatalog("sarees", 1, { fabric: "Banarasi Silk Sarees" });

    expect(getLabelIdsForProductTypes).toHaveBeenCalledWith(
      ["SAREES"],
      undefined,
      undefined,
      undefined,
      "business-1",
    );
  });

  it("includes published products by their configured Product Type when a legacy group ID no longer matches", async () => {
    mockImageAvailability(["8A2837.jpg"]);
    productTypeDocs = [{
      value: "UNSTITCHED SUITS",
      label: "unstitched suits",
      businessId: "business-1",
      isActive: true,
    }];
    getLabelIdsForProductTypes.mockResolvedValue(["published-product-type-label"]);
    list.mockResolvedValue({
      // A real storefront row always carries a loadable photo; scope tests only check which labels are listed.
      items: [{ id: "label-8a2837", barcode: "8A2837", itemId: "item-1", businessId: "business-1", image: "https://erp.wovenessence.in/august_8A_images/8A2837.jpg" }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });

    const result = await getBarcodeImageCatalog("unstitched-suits", 1);

    expect(getLabelIdsForProductGroups).toHaveBeenCalledWith(["6ae2ee1deb54c4ea4fd9b387"]);
    expect(getLabelIdsForProductTypes).toHaveBeenCalledWith(
      ["UNSTITCHED SUITS"],
      undefined,
      undefined,
      undefined,
      "business-1",
    );
    expect(list).toHaveBeenCalledWith(expect.objectContaining({
      labelIds: ["group-label", "published-product-type-label"],
    }));
    expect(result.items.map((item) => item.barcode)).toEqual(["8A2837"]);
  });

  it("matches Pre-cut Fabrics under ready-bits when ERP uses PRE-CUT FABRICS", async () => {
    mockImageAvailability(["4A1175.jpg"]);
    getLabelIdsForProductGroups.mockResolvedValue([]);
    productTypeDocs = [{
      value: "PRE-CUT FABRICS",
      label: "Pre-cut Fabrics",
      ecommerceSlug: "pre-cut-fabrics",
      businessId: "business-1",
      isActive: true,
    }];
    getLabelIdsForProductTypes.mockResolvedValue(["pre-cut-label"]);
    list.mockResolvedValue({
      items: [{ id: "pre-cut-label", barcode: "4A1175", itemId: "item-pc", businessId: "business-1", image: "https://erp.wovenessence.in/images/4A/4A1175.jpg" }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });

    const result = await getBarcodeImageCatalog("ready-bits", 1);

    expect(getLabelIdsForProductGroups).toHaveBeenCalledWith(["6ae2ee2ceb54c4ea4fd9b3b7"]);
    expect(getLabelIdsForProductTypes).toHaveBeenCalledWith(
      ["PRE-CUT FABRICS", "READY BITS"],
      undefined,
      undefined,
      undefined,
      "business-1",
    );
    expect(list).toHaveBeenCalledWith(expect.objectContaining({
      labelIds: ["pre-cut-label"],
    }));
    expect(result.items.map((item) => item.barcode)).toEqual(["4A1175"]);
  });

  it("retries add-on category lookup across businesses when scoped business returns no labels", async () => {
    mockImageAvailability(["10A1649.jpg"]);
    getLabelIdsForProductGroups.mockResolvedValue([]);
    productTypeDocs = [{
      value: "SAREES",
      ecommerceSlug: "sarees",
      businessId: "business-1",
      filterConfig: [{ key: "byWeave", displayLabel: "Weave" }],
    }];
    getLabelIdsForProductTypes
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(["other-business-label"]);
    list.mockResolvedValue({
      items: [{ id: "other-business-label", barcode: "10A1649", itemId: "item-pc", businessId: "business-2", image: "https://erp.wovenessence.in/images/10A/10A1649.jpg" }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });

    const result = await getBarcodeImageCatalog("ready-bits", 1);

    expect(getLabelIdsForProductTypes).toHaveBeenNthCalledWith(1, ["READY BITS", "PRE-CUT FABRICS"], undefined, undefined, undefined, "business-1");
    expect(getLabelIdsForProductTypes).toHaveBeenNthCalledWith(2, ["READY BITS", "PRE-CUT FABRICS"]);
    expect(result.items.map((item) => item.barcode)).toEqual(["10A1649"]);
  });

  it("keeps each barcode's own photo when several barcodes share one ERP e-commerce product", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([0xff]), { status: 206, headers: { "content-type": "image/jpeg" } })));
    const label = (barcode: string) => ({
      id: `label-${barcode}`,
      itemId: "item-dup",
      businessId: "business-1",
      barcode,
      image: `https://erp.wovenessence.in/august_8A_images/${barcode}.jpg`,
    });
    list.mockResolvedValue({ items: [label("8A1927"), label("8A1929")], total: 2, page: 1, limit: 48, pages: 1, skipped: 0 });
    loadErpEcommerceCatalogs.mockResolvedValue(new Map([
      ["item-dup:business-1", { displayName: "DU-P", raw: { image: "https://erp.wovenessence.in/august_8A_images/8A1927.jpg" } }],
    ]));

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(result.items.map((item) => item.image)).toEqual([
      "https://erp.wovenessence.in/august_8A_images/8A1927.jpg",
      "https://erp.wovenessence.in/august_8A_images/8A1929.jpg",
    ]);
    expect(result.items[1].ecommerce?.displayName).toBe("DU-P");
  });

  it("does not use a differently named ERP e-commerce image when the barcode has no photo that loads", async () => {
    mockImageAvailability(["brocade.jpg"]);
    const item = {
      id: "label-1",
      itemId: "item-1",
      businessId: "business-1",
      barcode: "8A2524",
      image: "https://erp.wovenessence.in/august_8A_images/8A2524.jpg",
    };
    list.mockResolvedValue({ items: [item], total: 1, page: 1, limit: 48, pages: 1, skipped: 0 });
    loadErpEcommerceCatalogs.mockResolvedValue(new Map([
      ["item-1:business-1", {
        displayName: "Brocade silk saree",
        ecommItemCode: "EC-2524",
        productType: "SAREES",
        printDescription: "Traditional brocade design",
        attributes: { weave: "Brocade" },
        raw: { image: "https://templeimg.blr1.digitaloceanspaces.com/brocade.jpg?X-Amz-Signature=expired" },
      }],
    ]));

    const result = await getBarcodeImageCatalog("sarees", 1);

    // The product-type config scan is now shared (60s cache) instead of re-read by the
    // catalog scope, so only the config read and the ERP e-commerce catalog lookup connect.
    // + one more for the whole-category scan that finds products without their own photo.
    expect(getErpConnection).toHaveBeenCalledTimes(3);
    expect(loadErpEcommerceCatalogs).toHaveBeenCalledWith(erpConnection, [item]);
    // brocade.jpg is not named for barcode 8A2524, so it is not this product's own photo: hidden.
    expect(result.items).toHaveLength(0);
  });

  it("keeps the generated barcode image when the ERP e-commerce image host is not allowed", async () => {
    mockImageAvailability(["8A2524.jpg"]);
    const item = {
      id: "label-1",
      itemId: "item-1",
      businessId: "business-1",
      barcode: "8A2524",
      image: "https://erp.wovenessence.in/august_8A_images/8A2524.jpg",
    };
    list.mockResolvedValue({ items: [item], total: 1, page: 1, limit: 48, pages: 1, skipped: 0 });
    loadErpEcommerceCatalogs.mockResolvedValue(new Map([
      ["item-1:business-1", { raw: { image: "https://untrusted.example/brocade.jpg" } }],
    ]));

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(result.items[0].image).toBe("https://erp.wovenessence.in/august_8A_images/8A2524.jpg");
  });

  it("attaches the saved gallery in order with the barcode photo as the default primary", async () => {
    mockImageAvailability(["8A2524.jpg", "side.jpg", "back.jpg"]);
    const image = "https://erp.wovenessence.in/august_8A_images/8A2524.jpg";
    list.mockResolvedValue({
      items: [{ id: "label-1", itemId: "item-1", businessId: "business-1", barcode: "8A2524", image, qtyNum: 12 }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });
    productMetaDocs = [{
      sku: "8A2524",
      extraImages: ["https://cdn.example.com/side.jpg", "https://cdn.example.com/back.jpg"],
    }];

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(list).toHaveBeenCalledWith(expect.objectContaining({
      labelIds: ["category-label"],
      availableOnly: true,
    }));
    expect(result.items[0].images).toEqual([
      image,
      "https://cdn.example.com/side.jpg",
      "https://cdn.example.com/back.jpg",
    ]);
  });

  it("uses the saved gallery primary override without overwriting the ERP barcode photo", async () => {
    mockImageAvailability(["8A2524.jpg", "gallery-primary.jpg", "side.jpg"]);
    const image = "https://erp.wovenessence.in/august_8A_images/8A2524.jpg";
    list.mockResolvedValue({
      items: [{ id: "label-1", itemId: "item-1", businessId: "business-1", barcode: "8A2524", image, qtyNum: 12 }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });
    productMetaDocs = [{
      sku: "8A2524",
      galleryPrimaryImage: "https://cdn.example.com/gallery-primary.jpg",
      extraImages: ["https://cdn.example.com/side.jpg"],
    }];

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(result.items[0].images).toEqual([
      "https://cdn.example.com/gallery-primary.jpg",
      "https://cdn.example.com/side.jpg",
    ]);
    expect(result.items[0].image).toBe("https://cdn.example.com/gallery-primary.jpg");
  });

  it("builds the saved gallery after the ERP e-commerce image replaces a missing barcode photo", async () => {
    mockImageAvailability(["templeimg.blr1.digitaloceanspaces.com", "texture.jpg"]);
    const erpImage = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/4A1277.jpg";
    list.mockResolvedValue({
      items: [{
        id: "label-1",
        itemId: "item-1",
        businessId: "business-1",
        barcode: "4A1277",
        image: "https://erp.wovenessence.in/august_8A_images/4A1277.jpg",
        qtyNum: 6,
      }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });
    loadErpEcommerceCatalogs.mockResolvedValue(new Map([
      ["item-1:business-1", {
        displayName: "4-M.DECOR",
        productType: "FABRICS",
        attributes: {},
        raw: { image: `${erpImage}?X-Amz-Signature=expired` },
      }],
    ]));
    productMetaDocs = [{
      sku: "4A1277",
      extraImages: ["https://cdn.example.com/texture.jpg"],
    }];

    const result = await getBarcodeImageCatalog("fabrics", 1, { barcode: "4A1277" });

    expect(result.items[0].image).toBe(erpImage);
    expect(result.items[0].images).toEqual([
      erpImage,
      "https://cdn.example.com/texture.jpg",
    ]);
  });

  it("uses only the barcode's own photo and website extras; shared ERP e-commerce extras are ignored", async () => {
    mockImageAvailability(["4A1277.jpg", "4A1277-side.jpg", "back.jpg", "4A1277-detail.jpg"]);
    const main = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/4A1277.jpg";
    const side = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/4A1277-side.jpg";
    const detail = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/4A1277-detail.jpg";
    list.mockResolvedValue({
      items: [{ id: "label-1", itemId: "item-1", businessId: "business-1", barcode: "4A1277", qtyNum: 6 }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });
    loadErpEcommerceCatalogs.mockResolvedValue(new Map([
      ["item-1:business-1", {
        displayName: "4-M.DECOR",
        attributes: {},
        raw: {
          image: main,
          additionalImages: [main, side, detail, side],
        },
      }],
    ]));
    productMetaDocs = [{
      sku: "4A1277",
      extraImages: [side, "https://cdn.example.com/back.jpg"],
    }];

    const result = await getBarcodeImageCatalog("fabrics", 1);

    expect(result.items[0].images).toEqual([
      main,
      side,
      "https://cdn.example.com/back.jpg",
    ]);
    expect(result.items[0].images).not.toContain(detail);
  });

  it("ignores ERP e-commerce additionalImages when no website gallery metadata exists", async () => {
    mockImageAvailability(["8A2524.jpg", "pallu.jpg"]);
    const main = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/8A2524.jpg";
    const pallu = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/8A2524-pallu.jpg";
    list.mockResolvedValue({
      items: [{ id: "label-1", itemId: "item-1", businessId: "business-1", barcode: "8A2524" }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });
    loadErpEcommerceCatalogs.mockResolvedValue(new Map([
      ["item-1:business-1", { attributes: {}, raw: { image: main, additionalImages: [pallu] } }],
    ]));

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(result.items[0].images).toEqual([main]);
    expect(result.items[0].erpAdditionalImages).toBeUndefined();
  });

  it("suppresses excluded images and keeps a clean alternate gallery image", async () => {
    mockImageAvailability(["clean.jpg"]);
    const barcode = "8A2524";
    const primary = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/8A2524.jpg";
    const excluded = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/8A2524-slip.jpg";
    const clean = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/8A2524-clean.jpg";
    list.mockResolvedValue({
      items: [{ id: "label-1", barcode, image: primary }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });
    productMetaDocs = [{
      sku: barcode,
      galleryPrimaryImage: excluded,
      extraImages: [excluded, clean],
    }];
    productImageExclusionDocs = [
      { sku: barcode, imageUrl: excluded, status: "excluded" },
      { sku: barcode, imageUrl: primary, status: "excluded" },
    ];

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(result.items[0].image).toBe(clean);
    expect(result.items[0].images).toEqual([clean]);
    expect(result.items[0].erpAdditionalImages).toBeUndefined();
  });

  it("does not restore an excluded barcode image as an automatic fallback", async () => {
    mockImageAvailability(["/barcodes/9A2766.jpg"]);
    const excluded = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/9A2766.jpg";
    list.mockResolvedValue({
      items: [{ id: "label-9a2766", barcode: "9A2766" }],
      total: 1,
      page: 1,
      limit: 1,
      pages: 1,
      skipped: 0,
    });
    productImageExclusionDocs = [{ sku: "9A2766", imageUrl: excluded, status: "excluded" }];

    const result = await getBarcodeImageCatalog("sarees", 1, { q: "9A2766" });

    // The only photo is excluded and no other exists: the product is hidden, not shown with a placeholder.
    expect(result.items).toHaveLength(0);
  });

  it("keeps a one-photo product as a one-image gallery", async () => {
    mockImageAvailability(["4A1277.jpg"]);
    const main = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/4A1277.jpg";
    list.mockResolvedValue({
      items: [{ id: "label-1", itemId: "item-1", businessId: "business-1", barcode: "4A1277", qtyNum: 6 }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });
    loadErpEcommerceCatalogs.mockResolvedValue(new Map([
      ["item-1:business-1", { displayName: "4-M.DECOR", attributes: {}, raw: { image: main, additionalImages: [] } }],
    ]));

    const result = await getBarcodeImageCatalog("fabrics", 1);

    expect(result.items[0].images).toEqual([main]);
  });

  it("caps the gallery (own photo + website extras) at five images", async () => {
    mockImageAvailability(["8A2524.jpg", "cdn.example.com"]);
    const main = "https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/8A2524.jpg";
    const extras = Array.from({ length: 6 }, (_, index) => `https://cdn.example.com/view-${index}.jpg`);
    list.mockResolvedValue({
      items: [{ id: "label-1", barcode: "8A2524", image: main }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });
    productMetaDocs = [{ sku: "8A2524", extraImages: extras }];

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(result.items[0].images).toHaveLength(5);
    expect(result.items[0].images?.slice(0, 3)).toEqual([main, extras[0], extras[1]]);
  });

  it("hides products with no loadable photo until they have one", async () => {
    loadErpEcommerceCatalogs.mockResolvedValue(new Map([
      ["item-no-photo:business-1", {
        raw: { image: "https://templeimg.blr1.digitaloceanspaces.com/no-photo.jpg" },
      }],
    ]));
    list.mockResolvedValue({
      items: [{
        id: "label-no-photo",
        itemId: "item-no-photo",
        businessId: "business-1",
        barcode: "8A9999",
        image: "https://erp.wovenessence.in/august_8A_images/8A9999.jpg",
      }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(result.total).toBe(0);
    expect(result.items).toHaveLength(0);
    expect(result.pages).toBe(0);
  });

  it("removes products without their own photo before paging so every page stays full", async () => {
    mockImageAvailability(["8A0001.jpg"]);
    getLabelIdsForProductTypes.mockResolvedValue(["label-1", "label-2"]);
    const label = (barcode: string) => ({
      id: `label-${barcode}`,
      barcode,
      image: `https://erp.wovenessence.in/august_8A_images/${barcode}.jpg`,
    });
    list.mockImplementation(async (params: { limit?: number; excludedBarcodes?: string[] }) => {
      // whole-category scan used to find the products without a photo
      if (params.limit === 96) return { items: [label("8A0001"), label("8A0002")], total: 2, page: 1, limit: 96, pages: 1, skipped: 0 };
      // the page query: the product without a photo must already be excluded here
      const items = [label("8A0001"), label("8A0002")].filter((item) => !params.excludedBarcodes?.includes(item.barcode));
      return { items, total: items.length, page: 1, limit: 48, pages: 1, skipped: 0 };
    });

    const result = await getBarcodeImageCatalog("sarees", 1);

    expect(result.items.map((item) => item.barcode)).toEqual(["8A0001"]);
    expect(result.total).toBe(1);
    const pageCall = list.mock.calls.map(([params]) => params).find((params) => params.limit === 48);
    expect(pageCall?.excludedBarcodes).toContain("8A0002");
    expect(pageCall?.excludedBarcodes).not.toContain("8A0001");
  });

  it("shares one catalog result for identical filters (TTL cache)", async () => {
    list.mockResolvedValue({ items: [], total: 0, page: 1, limit: 48, pages: 0, skipped: 0 });
    const [a, b] = await Promise.all([
      getBarcodeImageCatalog("sarees", 1, { sort: "newest" }),
      getBarcodeImageCatalog("sarees", 1, { sort: "newest" }),
    ]);

    expect(a).toEqual(b);
    expect(getLabelIdsForProductTypes).toHaveBeenCalledTimes(1);
    // One listing query + one scan of the whole category for products without their own photo (cached).
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("hides legacy category products whose photo is unavailable", async () => {
    mockImageAvailability(["9A9999.jpg"]);
    const makeLabel = (barcode: string) => ({
      id: `label-${barcode}`,
      barcode,
      image: `https://erp.wovenessence.in/august_8A_images/${barcode}.jpg`,
    });
    list
      .mockResolvedValueOnce({ items: [makeLabel("8A9998")], total: 1 })
      .mockResolvedValueOnce({ items: [makeLabel("9A9999")], total: 1 });

    const result = await getBarcodeImageSeries("sarees");

    expect(result.map((series) => series.items.map((item) => item.barcode))).toEqual([
      [],
      ["9A9999"],
    ]);
  });

  it("hides products whose image probe returns null (timeout/5xx) instead of showing Photo unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 502, headers: { "content-type": "text/html" } })));
    list.mockResolvedValue({
      items: [{
        id: "label-unverified",
        barcode: "OT5506",
        image: "https://erp.wovenessence.in/august_8A_images/OT5506.jpg",
      }],
      total: 1,
      page: 1,
      limit: 48,
      pages: 1,
      skipped: 0,
    });

    const result = await getBarcodeImageCatalog("plain-fabrics", 1);

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.pages).toBe(0);
  });
});
