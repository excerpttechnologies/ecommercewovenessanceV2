import type { NextRequest } from "next/server";
import { fail, handler, ok } from "@/lib/api/response";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { getWebConnection } from "@/lib/db";
import { mapOrder } from "@/lib/erp-mapping";
import {
  INDIA_POST_NEXT,
  INDIA_POST_SERVICES,
  INDIA_POST_TRACKING_URL,
  isValidTrackingNo,
  manualStep,
  normalizeTrackingNo,
  type ManualStatusStep,
} from "@/lib/india-post";
import { orderLookupFilter } from "@/lib/order-ref";
import { isShiprocketActive } from "@/lib/shipping-settings";
import { cancelShiprocketOrder, getShippingContext } from "@/lib/shiprocket";
import { OrderModel } from "@/models/erp/order.model";
import type { AnyDoc } from "@/models/_util";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ orderNo: string }> };

/** Order statuses from which a parcel can be posted. */
const SHIPPABLE = ["Confirmed", "Packed"];
/** Statuses from which an existing Shiprocket shipment (not yet Delivered) can be switched to India Post. */
const SWITCHABLE_FROM_SHIPROCKET = ["Confirmed", "Packed", "Shipped"];

async function tryCancelShiprocketForSwitch(shiprocketOrderId?: number): Promise<string> {
  if (!shiprocketOrderId) return "";
  try {
    const context = await getShippingContext();
    if (!context.config) return "Shiprocket cancel skipped (not configured)";
    const okCancel = await cancelShiprocketOrder(context, shiprocketOrderId);
    return okCancel ? "Shiprocket shipment cancelled" : "Shiprocket cancel not confirmed";
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Shiprocket cancel failed";
    return `Shiprocket cancel failed (${msg.slice(0, 120)})`;
  }
}

/** Shipping status saved for each manual step (keeps the existing shipping badges meaningful). */
const STEP_SHIPPING: Record<ManualStatusStep, string> = {
  "In transit": "in_transit",
  "Out for delivery": "out_for_delivery",
  Delivered: "delivered",
};

/**
 * POST /api/v1/admin/orders/:orderNo/india-post
 *
 * Manual India Post shipping. Shiprocket is not called and its data is left as it is.
 *   { action: "ship", trackingNo, service, postedAt?, postage?, note? }
 *       First time: saves the receipt details and marks the order Shipped.
 *       Again (before delivery): corrects the details without changing the status.
 *   { action: "status", step: "In transit" | "Out for delivery" | "Delivered" }
 *       Moves the parcel forward. It never moves back, and Delivered locks it.
 */
export const POST = handler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requireAdmin("orders:write");
  const actor = session.email ?? "admin";
  const { orderNo: rawOrderNo } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const M = OrderModel(await getWebConnection());
  const doc = await M.findOne(orderLookupFilter(rawOrderNo)).lean<AnyDoc>();
  if (!doc) return fail("NOT_FOUND", "Website order not found. RetailERP orders can't be shipped from here.", 404);
  const orderNo = String(doc.orderNo);
  const order = mapOrder(doc);
  const isIndiaPost = order.shipping.provider === "india_post";
  const now = new Date();

  if (body.action === "ship") {
    const trackingNo = normalizeTrackingNo(body.trackingNo);
    if (!isValidTrackingNo(trackingNo)) {
      return fail("VALIDATION_ERROR", "Enter the tracking number from the receipt, like EM123456789IN (2 letters, 9 numbers, IN).", 422);
    }
    const service = INDIA_POST_SERVICES.find((s) => s === body.service) ?? "Speed Post";
    const postageRaw = body.postage === "" || body.postage == null ? undefined : Number(body.postage);
    if (postageRaw != null && (!Number.isFinite(postageRaw) || postageRaw < 0 || postageRaw > 100000)) {
      return fail("VALIDATION_ERROR", "Postage must be an amount in rupees, like 80.", 422);
    }
    const postedAtRaw = typeof body.postedAt === "string" && body.postedAt ? new Date(body.postedAt) : now;
    if (Number.isNaN(postedAtRaw.getTime()) || postedAtRaw.getTime() > now.getTime() + 86_400_000) {
      return fail("VALIDATION_ERROR", "Date posted can't be in the future.", 422);
    }
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";

    // The same receipt number must never sit on two orders.
    const clash = await M.findOne(
      { orderNo: { $ne: orderNo }, $or: [{ "shipping.awbNo": trackingNo }, { awbNo: trackingNo }] },
      { orderNo: 1 },
    ).lean<AnyDoc>();
    if (clash) return fail("DUPLICATE_TRACKING", `This tracking number is already on order ${clash.orderNo}.`, 409);

    const manual = {
      carrier: "india_post",
      trackingNo,
      service,
      postedAt: postedAtRaw.toISOString(),
      ...(postageRaw != null ? { postage: Math.round(postageRaw * 100) / 100 } : {}),
      ...(note ? { note } : {}),
      by: actor,
      at: now.toISOString(),
    };
    const details = {
      "shipping.manual": manual,
      "shipping.awbNo": trackingNo,
      "shipping.courierName": `India Post · ${service}`,
      "shipping.trackingUrl": INDIA_POST_TRACKING_URL,
      "shipping.updatedAt": now.toISOString(),
      awbNo: trackingNo,
      courierName: `India Post · ${service}`,
    };

    if (isIndiaPost) {
      // Correction of a typo on the receipt details: status is left alone.
      if (order.orderStatus === "Delivered") return fail("LOCKED", "This order is delivered. Its tracking details are locked.", 409);
      const res = await M.updateOne(
        { orderNo, "shipping.provider": "india_post", orderStatus: { $ne: "Delivered" } },
        {
          $set: details,
          $push: { statusHistory: { status: order.orderStatus, note: `India Post details corrected · ${service} · ${trackingNo}`, by: actor, at: now } },
        },
      );
      if (!res.modifiedCount) return fail("CONFLICT", "The order changed while saving. Reload and try again.", 409);
      await audit(session, "order.india_post.edit", "order", orderNo, order.shipping.manual ?? null, manual, req);
      return ok({ orderNo, orderStatus: order.orderStatus, trackingNo });
    }

    const existingAwb = order.shipping.awbNo || doc.awbNo;
    const replaceShiprocket = Boolean(body.replaceShiprocket);
    const allowedStatuses = existingAwb && replaceShiprocket ? SWITCHABLE_FROM_SHIPROCKET : SHIPPABLE;

    if (!allowedStatuses.includes(order.orderStatus)) {
      return fail(
        "NOT_SHIPPABLE",
        `Only ${allowedStatuses.join(" or ")} orders can be shipped. This order is ${order.orderStatus}.`,
        409,
      );
    }
    const paid = doc.paymentStatus === "Paid" || doc.paymentMode === "COD";
    if (!paid) return fail("NOT_PAID", "This order isn't paid yet, so it can't be shipped.", 409);
    if (existingAwb && !replaceShiprocket) {
      return fail("HAS_COURIER", "This order already has a Shiprocket courier AWB. Confirm switching to India Post to replace it.", 409);
    }

    const shiprocketActive = isShiprocketActive();
    const shiprocketOrderId = order.shipping.shiprocketOrderId ?? (Number(doc.shiprocketOrderId) || undefined);
    const cancelNote =
      shiprocketActive && (existingAwb || shiprocketOrderId)
        ? await tryCancelShiprocketForSwitch(shiprocketOrderId)
        : "";

    const filter: AnyDoc = {
      orderNo,
      orderStatus: { $in: allowedStatuses },
      "shipping.provider": { $ne: "india_post" },
    };
    if (!replaceShiprocket) {
      filter.$and = [
        { $or: [{ awbNo: { $exists: false } }, { awbNo: null }, { awbNo: "" }] },
        { $or: [{ "shipping.awbNo": { $exists: false } }, { "shipping.awbNo": null }, { "shipping.awbNo": "" }] },
      ];
    }

    const switchNote = shiprocketActive && existingAwb ? ` · replaced Shiprocket AWB ${existingAwb}` : "";
    const cancelSuffix = cancelNote ? ` · ${cancelNote}` : "";

    // Atomic: only one person can ship/switch it, and India Post takes over from Shiprocket.
    const res = await M.updateOne(
      filter,
      {
        $set: {
          ...details,
          orderStatus: "Shipped",
          "shipping.provider": "india_post",
          "shipping.status": "awb_assigned",
          "shipping.lastError": null,
          "shipping.trackingEvents": [],
        },
        $unset: {
          shiprocketOrderId: "",
          shiprocketShipmentId: "",
          "shipping.shiprocketOrderId": "",
          "shipping.shiprocketShipmentId": "",
          "shipping.courierId": "",
          "shipping.pickupRequested": "",
          "shipping.pickupScheduledDate": "",
          "shipping.labelUrl": "",
          "shipping.manifestUrl": "",
          "shipping.invoiceUrl": "",
          "shipping.trackingStatus": "",
          "shipping.trackingUpdatedAt": "",
        },
        $push: {
          statusHistory: {
            status: "Shipped",
            note: `Shipped by India Post · ${service} · ${trackingNo}${postageRaw != null ? ` · postage ₹${postageRaw}` : ""}${note ? ` · ${note}` : ""}${switchNote}${cancelSuffix}`,
            by: actor,
            at: now,
          },
        },
      },
    );
    if (!res.modifiedCount) return fail("CONFLICT", "The order changed while saving. Reload and try again.", 409);
    await audit(
      session,
      existingAwb ? "order.india_post.switch" : "order.india_post.ship",
      "order",
      orderNo,
      { orderStatus: order.orderStatus, previousAwb: existingAwb ?? null },
      manual,
      req,
    );
    return ok({ orderNo, orderStatus: "Shipped", trackingNo, shiprocketCancelNote: cancelNote || undefined });
  }

  if (body.action === "status") {
    if (!isIndiaPost) return fail("NOT_INDIA_POST", "This order isn't shipped by India Post.", 409);
    const step = String(body.step ?? "") as ManualStatusStep;
    const current = manualStep(order.orderStatus, order.shipping.status);
    const allowed = INDIA_POST_NEXT[current] ?? [];
    if (!allowed.includes(step)) {
      return fail("BAD_TRANSITION", current === "Delivered" ? "This order is delivered and locked." : `Can't change ${current} to ${step}.`, 409);
    }
    const orderStatus = step === "In transit" ? "Shipped" : step;
    const set: Record<string, unknown> = {
      orderStatus,
      "shipping.status": STEP_SHIPPING[step],
      "shipping.trackingStatus": step,
      "shipping.trackingUpdatedAt": now.toISOString(),
      "shipping.updatedAt": now.toISOString(),
    };
    if (step === "Delivered" && doc.paymentMode === "COD") set.paymentStatus = "Paid";

    const res = await M.updateOne(
      { orderNo, "shipping.provider": "india_post", orderStatus: order.orderStatus, "shipping.status": doc.shipping?.status },
      { $set: set, $push: { statusHistory: { status: step, note: `India Post · ${order.shipping.manual?.trackingNo ?? ""}`.trim(), by: actor, at: now } } },
    );
    if (!res.modifiedCount) return fail("CONFLICT", "The order changed while saving. Reload and try again.", 409);
    await audit(session, "order.india_post.status", "order", orderNo, { step: current }, { step }, req);
    return ok({ orderNo, orderStatus, step });
  }

  return fail("BAD_ACTION", "Unknown action.", 400);
});
