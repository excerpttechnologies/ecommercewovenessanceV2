import { describe, expect, it } from "vitest";
import type { OrderShipping } from "@/domain/types";
import { INDIA_POST_TRACKING_URL, cleanOrderHistoryNote, isValidTrackingNo, normalizeTrackingNo } from "@/lib/india-post";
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

  it("disables Shiprocket by default and quotes India Post slabs by pincode", async () => {
    expect(isShiprocketActive()).toBe(false);
    const context: ShippingContext = {
      shipping: normalizeShippingSettings(),
      commerce: { shippingCharge: 100, freeShippingAbove: 4999, codEnabled: true, serviceablePincodePrefixes: [] },
      config: null,
    };
    expect(context.shipping.enabled).toBe(false);
    expect(context.shipping.autoCreateShipments).toBe(false);

    const blr = await quoteShipping(context, {
      deliveryPincode: "560011",
      package: { weight: 0.7, length: 30, breadth: 25, height: 5 },
      paymentMode: "PREPAID",
    });
    expect(blr.serviceable).toBe(true);
    expect(blr.fallback).toBe(false);
    expect(blr.shippingCharge).toBe(50);
    expect(blr.selectedCourier?.name).toBe("India Post · Bengaluru");

    const kar = await quoteShipping(context, {
      deliveryPincode: "570001",
      package: { weight: 0.7, length: 30, breadth: 25, height: 5 },
      paymentMode: "PREPAID",
    });
    expect(kar.shippingCharge).toBe(80);
    expect(kar.selectedCourier?.name).toBe("India Post · Karnataka");

    const outside = await quoteShipping(context, {
      deliveryPincode: "500050",
      package: { weight: 0.7, length: 30, breadth: 25, height: 5 },
      paymentMode: "PREPAID",
    });
    expect(outside.shippingCharge).toBe(100);
    expect(outside.selectedCourier?.name).toBe("India Post · Outside Karnataka");
  });

  it("cleans old Shiprocket history chatter on India Post orders", () => {
    expect(
      cleanOrderHistoryNote(
        "Shipped by India Post · Speed Post · EK964074005IN · postage ₹82 · Posted at Jayanagar III Block S.O · replaced Shiprocket AWB SF4531924215SPF · Shiprocket cancel skipped (not configured)",
        { isIndiaPost: true, shiprocketActive: false },
      ),
    ).toBe("Shipped by India Post · Speed Post · EK964074005IN · postage ₹82 · Posted at Jayanagar III Block S.O");
    expect(
      cleanOrderHistoryNote(
        "Shiprocket shipment 1818297987 · AWB SF4531924215SPF · Instant pickup - Shadowfax · Shiprocket (HTTP 400): Already in Pickup Queue.",
        { isIndiaPost: true, shiprocketActive: false },
      ),
    ).toBe("Order packed");
  });
});
