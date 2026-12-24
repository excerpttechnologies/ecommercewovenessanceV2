import { describe, expect, it, vi } from "vitest";
import {
  isLabelWithinStockAge,
  MAX_STOREFRONT_STOCK_AGE_DAYS,
  stockAgeCutoffDate,
  withinStockAgeMatch,
} from "@/lib/barcode-age";

const { aggregate, countDocuments } = vi.hoisted(() => ({
  aggregate: vi.fn(),
  countDocuments: vi.fn(),
}));

vi.mock("@/models/erp/barcode-label.model", () => ({
  BarcodeLabelModel: () => ({ aggregate, countDocuments }),
}));

vi.mock("@/lib/silk-certified", () => ({
  checkSilkCertifiedByBarcodes: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/product-print-descriptions", () => ({
  getImportedPrintDescriptions: vi.fn().mockResolvedValue(new Map()),
}));

const { MongoBarcodeLabelRepository, buildBarcodeMatch } = await import(
  "@/repositories/mongo/barcode-label.repository"
);

describe("barcode stock age eligibility (age <= 360 days)", () => {
  // 24 Dec 2026 14:00 IST -> 360 days ago IST midnight is 29 Dec 2025 00:00 IST (2025-12-28T18:30:00.000Z)
  const now = new Date("2026-12-24T08:30:00.000Z");

  it("computes the IST midnight cutoff 360 days back", () => {
    expect(MAX_STOREFRONT_STOCK_AGE_DAYS).toBe(360);
    expect(stockAgeCutoffDate(360, now).toISOString()).toBe("2025-12-28T18:30:00.000Z");
  });

  it("shows stock up to 360 days old and hides stock older than 360 days", () => {
    expect(
      isLabelWithinStockAge({ stockDate: new Date("2026-12-16T00:00:00.000Z") }, 360, now),
    ).toBe(true);
    expect(
      isLabelWithinStockAge({ stockDate: new Date("2025-12-29T00:00:00.000Z") }, 360, now),
    ).toBe(true);
    expect(
      isLabelWithinStockAge({ stockDate: new Date("2025-12-28T12:00:00.000Z") }, 360, now),
    ).toBe(false);
  });

  it("prefers stockDate over a newer import createdAt when stockDate is older than 360 days", () => {
    expect(
      isLabelWithinStockAge(
        {
          stockDate: new Date("2023-12-21T00:00:00.000Z"),
          createdAt: new Date("2026-11-07T11:45:46.815Z"),
          stockAge: 205,
        },
        360,
        now,
      ),
    ).toBe(false);
  });

  it("falls back to createdAt then stockAge only when stockDate is missing", () => {
    expect(
      isLabelWithinStockAge({ createdAt: new Date("2026-10-17T07:06:40.379Z") }, 360, now),
    ).toBe(true);
    expect(
      isLabelWithinStockAge({ createdAt: new Date("2024-05-01T00:00:00.000Z") }, 360, now),
    ).toBe(false);
    expect(isLabelWithinStockAge({ stockAge: 360 }, 360, now)).toBe(true);
    expect(isLabelWithinStockAge({ stockAge: 361 }, 360, now)).toBe(false);
    expect(isLabelWithinStockAge({ barcodeNo: "8A1001" }, 360, now)).toBe(true);
  });

  it("builds a MongoDB $or filter without $expr and wires it only into availableOnly", () => {
    const clause = withinStockAgeMatch(360, now);
    expect("$or" in clause).toBe(true);
    expect("$expr" in clause).toBe(false);

    const publicMatch = buildBarcodeMatch({ availableOnly: true });
    expect(Array.isArray(publicMatch.$and)).toBe(true);
    expect(publicMatch.$and).toHaveLength(3);

    const adminMatch = buildBarcodeMatch({ inStockStatusOnly: true });
    expect(adminMatch).toEqual({ status: "IN_STOCK" });
  });

  it("excludes > 360 day labels from getByBarcodes cart fallback", async () => {
    const oldDate = new Date("2020-01-01T00:00:00.000Z");
    const freshDate = new Date();
    aggregate.mockResolvedValueOnce([
      { _id: "old-1", barcodeNo: "OLD1", status: "IN_STOCK", qtyNum: 1, stockDate: oldDate },
      { _id: "new-1", barcodeNo: "NEW1", status: "IN_STOCK", qtyNum: 1, stockDate: freshDate },
    ]);

    const repo = new MongoBarcodeLabelRepository(async () => ({} as never));
    const items = await repo.getByBarcodes(["OLD1", "NEW1"]);
    expect(items.map((item) => item.barcode)).toEqual(["NEW1"]);
  });
});
