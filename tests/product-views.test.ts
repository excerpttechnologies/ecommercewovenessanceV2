import { beforeEach, describe, expect, it, vi } from "vitest";

const { getWebConnection, findOneAndUpdate, find, bulkWrite } = vi.hoisted(() => ({
  getWebConnection: vi.fn(),
  findOneAndUpdate: vi.fn(),
  find: vi.fn(),
  bulkWrite: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ getWebConnection }));
vi.mock("@/models/web/product-views.model", () => ({
  ProductViewsModel: () => ({ findOneAndUpdate, find, bulkWrite }),
}));

const { getProductViewCounts, incrementProductViews } = await import("@/lib/product-views");

describe("product views", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getWebConnection.mockResolvedValue({});
    findOneAndUpdate.mockReturnValue({
      select: () => ({ lean: vi.fn().mockResolvedValue({ views: 101 }) }),
    });
  });

  it("atomically increments from the 100-view baseline", async () => {
    await expect(incrementProductViews("SKU-1")).resolves.toBe(101);
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { sku: "SKU-1" },
      [{
        $set: {
          sku: { $literal: "SKU-1" },
          views: { $add: [{ $ifNull: ["$views", 100] }, 1] },
        },
      }],
      { upsert: true, new: true },
    );
  });

  it("retries a first-view unique-index race without upserting again", async () => {
    const duplicateKey = Object.assign(new Error("duplicate key"), { code: 11000 });
    findOneAndUpdate
      .mockImplementationOnce(() => { throw duplicateKey; })
      .mockReturnValueOnce({
        select: () => ({ lean: vi.fn().mockResolvedValue({ views: 102 }) }),
      });

    await expect(incrementProductViews("SKU-1")).resolves.toBe(102);
    expect(findOneAndUpdate).toHaveBeenNthCalledWith(2, { sku: "SKU-1" }, expect.any(Array), { new: true });
  });

  it("creates missing view records at 100 and returns saved counts", async () => {
    find
      .mockReturnValueOnce({ select: () => ({ lean: async () => [] }) })
      .mockReturnValueOnce({ select: () => ({ lean: async () => [{ sku: "SKU-1", views: 100 }] }) });

    await expect(getProductViewCounts(["SKU-1", "SKU-1", " "])).resolves.toEqual(new Map([["SKU-1", 100]]));
    expect(bulkWrite).toHaveBeenCalledWith(
      [{
        updateOne: {
          filter: { sku: "SKU-1" },
          update: { $setOnInsert: { sku: "SKU-1", views: 100 } },
          upsert: true,
        },
      }],
      { ordered: false },
    );
  });
});
