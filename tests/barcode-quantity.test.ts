import { describe, expect, it } from "vitest";
import {
  barcodeQuantity,
  hasPositiveBarcodeQuantity,
  minimumLengthForProductType,
} from "@/lib/barcode-quantity";

describe("barcode quantities", () => {
  it("uses the numeric ERP quantity even when the text field disagrees", () => {
    expect(barcodeQuantity({ qtyNum: 0, qty: "6" })).toBe(0);
    expect(hasPositiveBarcodeQuantity({ qtyNum: 0, qty: "6" })).toBe(false);
  });

  it("falls back to the text quantity only when the numeric field is unavailable or invalid", () => {
    expect(barcodeQuantity({ qtyNum: null, qty: "4.6" })).toBe(4.6);
    expect(barcodeQuantity({ qtyNum: "invalid", qty: "4.6" })).toBe(4.6);
    expect(hasPositiveBarcodeQuantity({ qtyNum: null, qty: "4.6" })).toBe(true);
  });

  it("applies the fabric-length threshold only to fabric product types", () => {
    expect(minimumLengthForProductType("FABRICS")).toBe(4.5);
    expect(minimumLengthForProductType("plain fabrics")).toBe(4.5);
    expect(minimumLengthForProductType("SAREES")).toBeUndefined();
  });
});
