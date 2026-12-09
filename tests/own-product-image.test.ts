import { describe, expect, it } from "vitest";
import { isOwnProductImage } from "@/lib/image-matcher";

describe("isOwnProductImage", () => {
  it("accepts a photo named after the product's own barcode", () => {
    expect(isOwnProductImage("https://templeimg.blr1.digitaloceanspaces.com/4A1196.jpg", "4A1196")).toBe(true);
    expect(isOwnProductImage("https://templeimg.blr1.digitaloceanspaces.com/1/1/barcodes/8a1932.jpg", "8A1932")).toBe(true);
    expect(isOwnProductImage("https://erp.wovenessence.in/august_8A_images/OE4243.jpg?x=1", "oe4243")).toBe(true);
    expect(isOwnProductImage("https://erp.wovenessence.in/august_8A_images/OE4243_2.jpg", "OE4243")).toBe(true);
  });

  it("rejects another product's or a shared default photo", () => {
    expect(isOwnProductImage("https://erp.wovenessence.in/august_8A_images/141317.jpg", "OE4243")).toBe(false);
    expect(isOwnProductImage("https://erp.wovenessence.in/august_8A_images/OT5453.jpg", "OT5506")).toBe(false);
    expect(isOwnProductImage("https://templeimg.blr1.digitaloceanspaces.com/OE4244.jpg", "OE4243")).toBe(false);
    expect(isOwnProductImage("https://erp.wovenessence.in/august_8A_images/OE42431.jpg", "OE4243")).toBe(false);
  });

  it("rejects known shared ERP uploads but accepts other ERP uploads", () => {
    const shared = "https://erp.wovenessence.in/api/files/3d/3db8726e22f4a60903bd27238009c2f83163f738387de2752d05998ecc4b41cd.jpg";
    expect(isOwnProductImage(shared, "OL2296")).toBe(false);
    const own = "https://erp.wovenessence.in/api/files/2a/2a3d8cd05762b858d5d4c86b6cb17bf403b4cd1defcf0f8d61388838cf200c84.jpg";
    expect(isOwnProductImage(own, "OD3258")).toBe(true);
  });

  it("accepts website-admin uploads and data images, and rejects empty input", () => {
    expect(isOwnProductImage("/api/v1/uploads/products/abc.webp", "OE4243")).toBe(true);
    expect(isOwnProductImage("data:image/png;base64,AAAA", "OE4243")).toBe(true);
    expect(isOwnProductImage("", "OE4243")).toBe(false);
  });
});
