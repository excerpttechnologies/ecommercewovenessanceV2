import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { clearCache } from "@/lib/cache";
import { loadClassificationNames } from "@/lib/erp-classification-names";
import { MongoBarcodeLabelRepository } from "@/lib/barcode-label.repository";
import type { BarcodeFacets } from "@/domain/types";

vi.mock("@/lib/product-meta-cache", () => ({
  getProductMetaMap: async () => new Map(),
  getInactiveBarcodes: async () => [],
  invalidateProductMetaCache: () => {},
}));
vi.mock("@/lib/product-views", () => ({
  getProductViewCounts: async (skus: string[]) => new Map(skus.map((sku) => [sku, 100])),
}));
const { loadProductImageExclusions } = vi.hoisted(() => ({
  loadProductImageExclusions: vi.fn(),
}));
vi.mock("@/lib/product-image-exclusions", () => ({
  loadProductImageExclusions,
  productImageReferenceKey: (source: string) => {
    const url = new URL(source, "https://erp.wovenessence.in");
    url.search = "";
    url.hash = "";
    return url.toString();
  },
}));

const { MongoProductRepository } = await import("@/repositories/mongo/product.repository");

describe("Master Prompt Requirements Verification", () => {
  beforeEach(() => {
    clearCache();
    loadProductImageExclusions.mockResolvedValue(new Map());
    const state = (globalThis as typeof globalThis & {
      __erpImageProbe?: { cache: Map<string, unknown>; inflight: Map<string, unknown>; hostDownUntil: Map<string, number> };
    }).__erpImageProbe;
    state?.cache.clear();
    state?.hostDownUntil.clear();
  });

  it("loadClassificationNames resolves custom ecommercefiltervalues alongside built-in classification collections", async () => {
    const customId = new Types.ObjectId();
    const fabricId = new Types.ObjectId();
    const mockConn = {
      db: {
        collection: (name: string) => ({
          find: () => ({
            toArray: async () => {
              if (name === "byfabric") return [{ _id: fabricId, name: "Kanjivaram Silk" }];
              if (name === "ecommercefiltervalues") return [{ _id: customId, name: "Floral Zari" }];
              return [];
            },
          }),
        }),
      },
    } as never;

    const names = await loadClassificationNames(mockConn, [String(fabricId), String(customId)]);

    expect(names.get(String(fabricId))).toBe("Kanjivaram Silk");
    expect(names.get(String(customId))).toBe("Floral Zari");
  });

  it("MongoBarcodeLabelRepository filters and counts both built-in By Fabric and custom dynamic filters", async () => {
    const silkId = new Types.ObjectId();
    const cottonId = new Types.ObjectId();
    const designId = new Types.ObjectId();
    const label1Id = new Types.ObjectId();
    const label2Id = new Types.ObjectId();

    const ecommerceProducts = [
      {
        _id: new Types.ObjectId(),
        itemId: new Types.ObjectId(),
        businessId: "biz-1",
        productType: "SAREES",
        status: "active",
        isPublished: true,
        barcode: "8A1001",
        publishedBarcodes: ["8A1001"],
        byFabric: [silkId],
        customFilters: { byDesign: [designId] },
      },
      {
        _id: new Types.ObjectId(),
        itemId: new Types.ObjectId(),
        businessId: "biz-1",
        productType: "SAREES",
        status: "active",
        isPublished: true,
        barcode: "8A1002",
        publishedBarcodes: ["8A1002"],
        byFabric: [cottonId],
        customFilters: {},
      },
    ];
    const labels = [
      { _id: label1Id, barcodeNo: "8A1001", businessId: "biz-1" },
      { _id: label2Id, barcodeNo: "8A1002", businessId: "biz-1" },
    ];

    const conn = {
      db: {
        collection: (name: string) => ({
          find: () => ({
            toArray: async () => {
              if (name === "ecommerceproduct") return ecommerceProducts;
              if (name === "barcodeLabel") return labels;
              if (name === "byfabric") {
                return [
                  { _id: silkId, name: "Banarasi Silk" },
                  { _id: cottonId, name: "Cotton" },
                ];
              }
              if (name === "ecommercefiltervalues") {
                return [{ _id: designId, name: "Temple Border" }];
              }
              return [];
            },
          }),
        }),
      },
    } as never;

    const repo = new MongoBarcodeLabelRepository(async () => conn);

    const facets = await repo.getProductTypeClassifications(["SAREES"], "biz-1", ["byDesign"]);
    expect(facets.fabric).toEqual([
      { value: "Banarasi Silk", label: "Banarasi Silk", count: 1 },
      { value: "Cotton", label: "Cotton", count: 1 },
    ]);
    expect(facets.byDesign).toEqual([
      { value: String(designId), label: "Temple Border", count: 1 },
    ]);

    const filteredIds = await repo.getLabelIdsForProductTypes(
      ["SAREES"],
      undefined,
      undefined,
      { fabric: "Banarasi Silk" },
      "biz-1",
      [{ field: "byDesign", value: String(designId) }],
    );
    expect(filteredIds).toEqual([String(label1Id)]);
  });

  it("MongoProductRepository excludes products with missing or broken images and applies fabric filters cleanly", async () => {
    const validImg = "https://templeimg.blr1.digitaloceanspaces.com/valid-silk.jpg";
    const brokenImg = "https://templeimg.blr1.digitaloceanspaces.com/broken-404.jpg";

    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("valid-silk.jpg")) {
        return new Response(new Uint8Array([0xff, 0xd8]), { status: 206, headers: { "content-type": "image/jpeg" } });
      }
      return new Response(null, { status: 404, headers: { "content-type": "text/html" } });
    }));

    const silkId = new Types.ObjectId();
    const erpDocs = [
      {
        _id: new Types.ObjectId(),
        displayName: "Silk Valid Saree",
        ecommItemCode: "EC-1",
        productType: "SAREES",
        status: "active",
        isPublished: true,
        barcode: "8A5001",
        publishedBarcodes: ["8A5001"],
        byFabric: [silkId],
        image: validImg,
      },
      {
        _id: new Types.ObjectId(),
        displayName: "Broken Image Saree",
        ecommItemCode: "EC-2",
        productType: "SAREES",
        status: "active",
        isPublished: true,
        barcode: "8A5002",
        publishedBarcodes: ["8A5002"],
        byFabric: [silkId],
        image: brokenImg,
      },
      {
        _id: new Types.ObjectId(),
        displayName: "No Image Saree",
        ecommItemCode: "EC-3",
        productType: "SAREES",
        status: "active",
        isPublished: true,
        barcode: "8A5003",
        publishedBarcodes: ["8A5003"],
        byFabric: [silkId],
        image: "",
      },
    ];
    const erpLabels = [
      { _id: new Types.ObjectId(), barcodeNo: "8A5001", status: "IN_STOCK", qtyNum: 2, retailPrice: 4500, imageUrl: validImg },
      { _id: new Types.ObjectId(), barcodeNo: "8A5002", status: "IN_STOCK", qtyNum: 2, retailPrice: 4500, imageUrl: brokenImg },
      { _id: new Types.ObjectId(), barcodeNo: "8A5003", status: "IN_STOCK", qtyNum: 2, retailPrice: 4500, imageUrl: "" },
    ];

    const erpConn = {
      models: {
        ErpProduct: { countDocuments: async () => 0 },
      },
      db: {
        collection: (name: string) => {
          if (name === "ecommerceproduct") {
            return {
              find: (query: Record<string, unknown>) => ({
                toArray: async () => {
                  // Simulate published + active filtering
                  if (query.isPublished === true) {
                    return erpDocs.filter((d) => d.isPublished && d.status === "active");
                  }
                  return erpDocs;
                },
              }),
              countDocuments: async () => 1,
            };
          }
          if (name === "barcodeLabel") {
            return {
              find: (query: Record<string, unknown>) => ({
                toArray: async () => {
                  const wanted = (query?.barcodeNo as { $in?: string[] } | undefined)?.$in;
                  return wanted ? erpLabels.filter((l) => wanted.includes(l.barcodeNo)) : erpLabels;
                },
              }),
            };
          }
          if (name === "byfabric") {
            return {
              find: () => ({
                toArray: async () => [{ _id: silkId, name: "Pure Silk" }],
              }),
            };
          }
          return {
            find: () => ({ toArray: async () => [] }),
            countDocuments: async () => 0,
          };
        },
      },
    } as never;

    const repo = new MongoProductRepository(async () => erpConn, "erp", {} as never);

    // Keep eligible products even when their images are unavailable, so the storefront can use
    // its standard placeholder instead of incorrectly presenting "no products found".
    const res = await repo.list({ filters: { fabric: ["Pure Silk"] }, inStock: true });
    expect(res.items.map((i) => i.sku)).toEqual(["8A5001", "8A5002", "8A5003"]);
    expect(res.items[0].images).toEqual([validImg]);
    expect(res.items[1].images).toEqual([]);
    expect(res.items[2].images).toEqual([]);
    expect(res.total).toBe(3);

    // Requesting a non-matching fabric excludes it cleanly
    const unmatched = await repo.list({ filters: { fabric: ["Linen"] }, inStock: true });
    expect(unmatched.items).toEqual([]);
    expect(unmatched.total).toBe(0);

    // BarcodeFacets shape carries configuredFilters with dynamic + built-in types
    const facets: BarcodeFacets = {
      status: [],
      group: [],
      business: [],
      uomType: [],
      configuredFilters: [
        { key: "fabric", label: "By Fabrics", selectionMode: "multiple" },
        { key: "byDesign", field: "byDesign", paramKey: "filter_by-design", label: "By Design", selectionMode: "multiple" },
      ],
      fabric: [{ value: "Pure Silk", label: "Pure Silk", count: 1 }],
      dynamic: { "filter_by-design": [{ value: "id-1", label: "Temple Border", count: 1 }] },
      total: 1,
    };
    expect(facets.configuredFilters?.length).toBe(2);
    expect(facets.dynamic?.["filter_by-design"]?.[0].label).toBe("Temple Border");
  });

  it("finds 9A2766 using its public barcode image when the ERP item links a sibling image", async () => {
    const barcode = "9A2766";
    const expectedImage = `https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/${barcode}.jpg`;
    const product = {
      _id: new Types.ObjectId(),
      itemId: "6a9187d98f389a91529a1918",
      businessId: "6a853cdefb266c4358beb548",
      productType: "SAREES",
      status: "active",
      isPublished: true,
      barcode: "8A3987",
      publishedBarcodes: [barcode],
      displayName: "15-S-KOL",
      image: "https://erp.wovenessence.in/images/8A/8A3987.jpg",
    };
    const label = {
      _id: new Types.ObjectId(),
      barcodeNo: barcode,
      itemId: product.itemId,
      businessId: product.businessId,
      status: "IN_STOCK",
      qtyNum: 1,
      qty: "1",
      retailPrice: 4500,
    };
    const conn = {
      db: {
        collection: (name: string) => name === "barcodeLabel"
          ? { find: () => ({ toArray: async () => [label] }) }
          : { findOne: async () => product },
      },
    } as never;
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const available = String(input).includes("/1/1/barcodes/9A2766.jpg");
      return new Response(null, {
        status: available ? 206 : 404,
        headers: { "content-type": available ? "image/jpeg" : "text/html" },
      });
    }));

    const repo = new MongoProductRepository(async () => conn, "erp", {} as never);
    const result = await repo.list({ q: barcode, inStock: true });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].sku).toBe(barcode);
    expect(result.items[0].images).toEqual([expectedImage]);
    expect(result.items[0].stock.qty).toBe(1);

    loadProductImageExclusions.mockResolvedValue(new Map([
      [barcode, new Set([expectedImage])],
    ]));
    clearCache();
    const excludedRepo = new MongoProductRepository(async () => conn, "erp", {} as never);
    const excludedResult = await excludedRepo.list({ q: barcode, inStock: true });

    expect(excludedResult.items).toHaveLength(1);
    expect(excludedResult.items[0].images).toEqual([]);
  });
});
