import { describe, expect, it } from "vitest";
import type { OrderShipping } from "@/domain/types";
import { INDIA_POST_TRACKING_URL, isValidTrackingNo, normalizeTrackingNo } from "@/lib/india-post";
import { normalizeOrderShipping } from "@/lib/order-shipping";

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
});
