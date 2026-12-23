/**
 * Manual shipping through India Post (added 2026-12-19).
 *
 * Staff post the parcel at a post office, then type the consignment number from the receipt into
 * the admin. Nothing here talks to India Post: statuses are updated by hand, and customers check
 * the live status on India Post's own website. Shiprocket is untouched and stays available.
 */
import type { ManualShipment } from "@/domain/types";

/**
 * India Post's tracking box: it sits at the top of their home page and asks for a captcha, so the
 * number can't be passed in the link (we offer a Copy button instead). Their old
 * /_layouts/15/…/trackconsignment.aspx page no longer works (502, checked 19 Dec 2026).
 */
export const INDIA_POST_TRACKING_URL = "https://www.indiapost.gov.in/#home-banner";

export const INDIA_POST_SERVICES = ["Speed Post", "Registered Post", "Parcel"] as const;
export type IndiaPostService = (typeof INDIA_POST_SERVICES)[number];

/** India Post consignment numbers: 2 letters, 9 digits, "IN" (e.g. EM123456789IN). */
const TRACKING_RX = /^[A-Z]{2}\d{9}IN$/;

/** Upper-cases and strips spaces so "em 123 456 789 in" and "EM123456789IN" are the same number. */
export function normalizeTrackingNo(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, "").toUpperCase();
}

export function isValidTrackingNo(value: string): boolean {
  return TRACKING_RX.test(value);
}

/** Order statuses staff can move an India Post order to, from its current status. */
export const INDIA_POST_NEXT: Record<string, ManualStatusStep[]> = {
  Shipped: ["In transit", "Out for delivery", "Delivered"],
  "In transit": ["Out for delivery", "Delivered"],
  "Out for delivery": ["Delivered"],
};
export type ManualStatusStep = "In transit" | "Out for delivery" | "Delivered";
export const MANUAL_STATUS_STEPS: ManualStatusStep[] = ["In transit", "Out for delivery", "Delivered"];

/**
 * "In transit" is not an order status on this site (orders stay "Shipped" while moving),
 * so the current step is read from the shipping status.
 */
export function manualStep(orderStatus: string, shippingStatus?: string): string {
  if (orderStatus === "Shipped" && shippingStatus === "in_transit") return "In transit";
  return orderStatus;
}

export function courierLabel(manual: Pick<ManualShipment, "service">): string {
  return `India Post · ${manual.service}`;
}

/** Hide stale Shiprocket chatter in order history notes on India Post orders (or while Shiprocket is off). */
export function cleanOrderHistoryNote(
  note: string | undefined | null,
  options: { isIndiaPost?: boolean; shiprocketActive?: boolean },
): string {
  const raw = String(note ?? "").trim();
  if (!raw) return "";
  if (options.shiprocketActive && !options.isIndiaPost) return raw;
  if (/^Shiprocket shipment\b/i.test(raw)) return "Order packed";
  return raw
    .replace(/\s*·\s*replaced Shiprocket AWB\b[^·]*/gi, "")
    .replace(/\s*·\s*Shiprocket cancel\b[^·]*/gi, "")
    .trim();
}
