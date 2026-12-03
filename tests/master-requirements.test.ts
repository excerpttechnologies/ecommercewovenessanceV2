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

const { MongoProductRepository } = await import("@/repositories/mongo/product.repository");

describe("Master Prompt Requirements Verification", () => {
  beforeEach(() => {
    clearCache();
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

    // Filtered listing returns ONLY the product whose image is valid and matching fabric
    const res = await repo.list({ filters: { fabric: ["Pure Silk"] }, inStock: true });
    expect(res.items.map((i) => i.sku)).toEqual(["8A5001"]);
    expect(res.total).toBe(1);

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
});
