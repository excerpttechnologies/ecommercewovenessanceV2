import { describe, expect, it } from "vitest";
import type { OrderShipping } from "@/domain/types";
import { INDIA_POST_TRACKING_URL, isValidTrackingNo, normalizeTrackingNo } from "@/lib/india-post";
import { normalizeOrderShipping } from "@/lib/order-shipping";
import { isShiprocketActive, normalizeShippingSettings } from "@/lib/shipping-settings";
import { quoteShipping } from "@/lib/shiprocket/serviceability";
import type { ShippingContext } from "@/lib/shiprocket/config";

describe("India Post shipping", () => {
  it("uses the current tracking link even when an old one was saved on the order", () => {
    const saved: Partial<OrderShipping> = { provider: "india_post", trackingUrl: "https://www.indiapost.gov.in/old.aspx" };
    expect(normalizeOrderShipping(saved).trackingUrl).toBe(INDIA_POST_TRACKING_URL);
  });

  it("leaves Shiprocket tracking links alone", () => {
    expect(normalizeOrderShipping({ provider: "shiprocket", trackingUrl: "https://example.com/t/1" }).trackingUrl).toBe("https://example.com/t/1");
  });

  it("accepts only India Post tracking numbers", () => {
    expect(isValidTrackingNo(normalizeTrackingNo("em 123 456 789 in"))).toBe(true);
    expect(isValidTrackingNo("ABC123")).toBe(false);
  });

  it("disables Shiprocket by default and quotes India Post flat shipping", async () => {
    expect(isShiprocketActive()).toBe(false);
    const context: ShippingContext = {
      shipping: normalizeShippingSettings(),
      commerce: { shippingCharge: 100, freeShippingAbove: 4999, codEnabled: true, serviceablePincodePrefixes: [] },
      config: null,
    };
    expect(context.shipping.enabled).toBe(false);
    expect(context.shipping.autoCreateShipments).toBe(false);

    const quote = await quoteShipping(context, {
      deliveryPincode: "500050",
      package: { weight: 0.7, length: 30, breadth: 25, height: 5 },
      paymentMode: "PREPAID",
    });
    expect(quote.serviceable).toBe(true);
    expect(quote.fallback).toBe(false);
    expect(quote.shippingCharge).toBe(100);
    expect(quote.selectedCourier?.name).toBe("India Post");
  });
});
