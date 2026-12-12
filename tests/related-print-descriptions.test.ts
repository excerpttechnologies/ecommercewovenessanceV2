import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/product-views", () => ({
  getProductViewCounts: vi.fn(async () => new Map([["10A1650", 116]])),
}));

vi.mock("@/lib/product-print-descriptions", () => ({
  getImportedPrintDescriptions: vi.fn(async () => new Map()),
}));

const { MongoProductRepository } = await import("@/repositories/mongo/product.repository");

describe("MongoProductRepository.related", () => {
  it("overlays ERP printDescription onto related product cards", async () => {
    const labelDocs = [
      {
        _id: "label-1",
        barcodeNo: "10A1650",
        printDescription: "BLENDED FANCY BROCADE . BANARASI DESIGN WEAVE BLOUSE FABRIC",
      },
    ];
    const find = vi.fn(() => ({
      sort: vi.fn(() => ({
        toArray: vi.fn(async () => labelDocs),
      })),
    }));
    const conn = async () => ({
      db: {
        collection: vi.fn(() => ({ find })),
      },
    }) as never;

    const repo = new MongoProductRepository(conn, "erp", {} as never);
    vi.spyOn(repo as never, "erpList" as never).mockResolvedValue({
      items: [
        {
          id: "card-1",
          sku: "10A1650",
          name: "4-VNS",
          slug: "4-vns-10a1650",
          category: "Fabrics",
          pricing: { mrp: 1080, sellingPrice: 1080, discountPercent: 0, gstPercent: 5, currency: "INR" },
          stock: { qty: 15, status: "in_stock" },
          images: ["/uploads/10A1650.jpg"],
          isNewArrival: false,
          source: "erp",
        },
      ],
      total: 1,
      page: 1,
      limit: 9,
      pages: 1,
    } as never);

    const cards = await repo.related({
      id: "prod-1",
      sku: "10A1651",
      name: "4-VNS",
      slug: "4-vns-10a1651",
      category: "Fabrics",
      description: "",
      occasion: [],
      tags: [],
      blouseIncluded: false,
      dimensions: {},
      pricing: { mrp: 1080, sellingPrice: 1080, discountPercent: 0, gstPercent: 5, currency: "INR" },
      stock: { qty: 11.5, status: "in_stock" },
      images: ["/uploads/10A1651.jpg"],
      isActive: true,
      isNewArrival: false,
      source: "erp",
    }, 8);

    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      sku: "10A1650",
      views: 116,
      printDescription: "BLENDED FANCY BROCADE . BANARASI DESIGN WEAVE BLOUSE FABRIC",
    });
  });
});
