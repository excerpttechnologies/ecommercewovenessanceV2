import type { NextRequest } from "next/server";
import { fail, handler, ok } from "@/lib/api/response";
import { getCustomerSession } from "@/lib/auth";
import { getOrders } from "@/repositories";
import { isShiprocketActive } from "@/lib/shipping-settings";
import { applyTrackingToOrder, getTracking, getShippingContext } from "@/lib/shiprocket";
import { safeError } from "@/lib/shiprocket";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/orders/:orderNo/tracking?phone=…[&refresh=1]
 * Customer-facing tracking for their own order (session owner or matching phone).
 * Server-side fetch with caching; `refresh=1` bypasses the cache.
 */
export const GET = handler(async (req: NextRequest, ctx: { params: Promise<{ orderNo: string }> }) => {
  const { orderNo } = await ctx.params;
  const order = await getOrders().getByOrderNo(orderNo);
  if (!order) return fail("NOT_FOUND", "Order not found", 404);

  const session = await getCustomerSession();
  const phone = req.nextUrl.searchParams.get("phone");
  const owner = session?.sub === order.customerId || (phone && order.shippingAddress.phone === phone.replace(/\D/g, "").slice(-10));
  if (!owner) return fail("FORBIDDEN", "Enter the phone number used on the order to view it", 403);

  const awb = order.shipping?.awbNo ?? order.awbNo;
  const shipmentId = order.shipping?.shiprocketShipmentId ?? order.shiprocketShipmentId;
  if (!awb && !shipmentId) {
    return ok({
      available: false,
      status: order.shipping?.status ?? "not_created",
      message:
        order.shipping?.status === "failed"
          ? "Shipment could not be created. Our team is on it."
          : "Tracking will appear once your order is posted via India Post.",
      shipping: order.shipping,
    });
  }

  // [INDIA POST] Posted by hand: show what staff saved, never ask Shiprocket about it.
  const manual = order.shipping?.provider === "india_post" ? order.shipping.manual : undefined;
  if (manual) {
    return ok(
      {
        available: true,
        manual: true,
        tracking: {
          awb: manual.trackingNo,
          courierName: `India Post · ${manual.service}`,
          status: order.shipping?.status ?? "awb_assigned",
          trackingUrl: order.shipping?.trackingUrl,
          events: [],
          updatedAt: order.shipping?.updatedAt ?? manual.at ?? new Date().toISOString(),
        },
      },
      { cache: "no-store" },
    );
  }

  if (!isShiprocketActive()) {
    return ok(
      {
        available: Boolean(awb),
        tracking: awb
          ? {
              awb,
              courierName: order.shipping?.courierName ?? order.courierName,
              status: order.shipping?.status ?? "awb_assigned",
              estimatedDelivery: order.shipping?.estimatedDelivery,
              trackingUrl: order.shipping?.trackingUrl,
              events: order.shipping?.trackingEvents ?? [],
              updatedAt: order.shipping?.updatedAt ?? new Date().toISOString(),
            }
          : undefined,
        status: order.shipping?.status ?? "not_created",
        trackingUrl: order.shipping?.trackingUrl,
        trackingEvents: order.shipping?.trackingEvents ?? [],
        etaDays: order.shipping?.etaDays,
        estimatedDelivery: order.shipping?.estimatedDelivery,
      },
      { cache: "no-store" },
    );
  }

  try {
    const context = await getShippingContext();
    const refresh = req.nextUrl.searchParams.get("refresh") === "1";
    const tracking = await getTracking(context, { awb: awb ?? undefined, shipmentId: shipmentId ?? undefined }, { refresh });
    await applyTrackingToOrder(order.orderNo, tracking);
    return ok({ available: true, tracking, shipping: order.shipping }, { cache: "no-store" });
  } catch (error) {
    const safe = safeError(error);
    return ok(
      {
        available: false,
        status: order.shipping?.status ?? "not_created",
        message: safe.message,
        trackingUrl: order.shipping?.trackingUrl,
        trackingEvents: order.shipping?.trackingEvents ?? [],
        etaDays: order.shipping?.etaDays,
        estimatedDelivery: order.shipping?.estimatedDelivery,
      },
      { cache: "no-store" },
    );
  }
});
