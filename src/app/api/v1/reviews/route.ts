
import type { NextRequest } from "next/server";
import { z } from "zod";
import { parseBody } from "@/lib/api/body";
import { fail, handler, ok } from "@/lib/api/response";
import { getCustomerSession } from "@/lib/auth";
import { getWebConnection } from "@/lib/db";
import { ReviewModel } from "@/models/web/commerce.models";
import { OrderModel } from "@/models/erp/order.model";
import { ORDER_FIELDS, ORDER_ITEM_FIELDS } from "@/lib/erp-mapping";

export const dynamic = "force-dynamic";

export const GET = handler(async (req: NextRequest) => {
  const params = req.nextUrl.searchParams;
  const sku = params.get("sku");

  const conn = await getWebConnection();
  const M = ReviewModel(conn);

  // Product-specific reviews and customer review eligibility.
  if (sku) {
    const docs = await M.find({ sku, status: "approved" })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const count = docs.length;
    const avg = count
      ? docs.reduce((sum, review) => sum + review.rating, 0) / count
      : 0;

    const session = await getCustomerSession();
    let canReview = false;

    if (session) {
      const O = OrderModel(conn);

      canReview = !!(await O.exists({
        [ORDER_FIELDS.customerId]: session.sub,
        [`${ORDER_FIELDS.items}.${ORDER_ITEM_FIELDS.sku}`]: sku,
        [ORDER_FIELDS.orderStatus]: "Delivered",
      }));
    }

    return ok({
      items: docs.map((review) => ({
        id: String(review._id),
        customerName: review.customerName,
        rating: review.rating,
        title: review.title || "",
        body: review.body,
        images: review.images ?? [],
        createdAt: review.createdAt,
        isVerifiedPurchase: review.isVerifiedPurchase,
      })),
      avg,
      count,
      canReview,
    });
  }

  // General review listing with pagination and sorting.
  const page = Math.max(1, Number(params.get("page") || 1));
  const limit = Math.min(50, Math.max(1, Number(params.get("limit") || 12)));

  const ratingParam = Number(params.get("rating") || 0);
  const rating =
    Number.isInteger(ratingParam) && ratingParam >= 1 && ratingParam <= 5
      ? ratingParam
      : 0;

  const sortParam = params.get("sort") || "newest";

  // `_id` breaks ties: without it, reviews with the same date can repeat on two pages while others are skipped.
  const sort: Record<string, 1 | -1> =
    sortParam === "highest"
      ? { rating: -1, createdAt: -1, _id: -1 }
      : sortParam === "lowest"
        ? { rating: 1, createdAt: -1, _id: -1 }
        : { createdAt: -1, _id: -1 };

  const filter: Record<string, unknown> = { status: "approved" };

  if (rating) {
    filter.rating = rating;
  }

  const [docs, total, aggregate] = await Promise.all([
    M.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    M.countDocuments(filter),

    M.aggregate([
      { $match: filter },
      { $group: { _id: null, average: { $avg: "$rating" } } },
    ]),
  ]);

  return ok(
    {
      items: docs.map((review) => ({
        id: String(review._id),
        sku: review.sku,
        customerName: review.customerName,
        rating: review.rating,
        title: review.title || "",
        body: review.body,
        images: review.images ?? [],
        createdAt: review.createdAt,
        isVerifiedPurchase: review.isVerifiedPurchase,
      })),
      count: total,
      avg: aggregate[0]?.average ?? 0,
    },
    {
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  );
});

export const POST = handler(async (req: NextRequest) => {
  const b = await parseBody(
    req,
    z.object({
      sku: z.string().trim().min(1),
      customerName: z.string().trim().min(2).max(80),
      rating: z.number().int().min(1).max(5),
      title: z.string().trim().max(120).optional(),
      body: z.string().trim().min(10).max(2000),
      images: z.array(z.string().max(500)).max(5).optional().default([]),
    }),
  );

  if (!b.ok) return b.res;

  const imagePrefix =
    `/api/v1/uploads/reviews/${encodeURIComponent(b.data.sku.toLowerCase())}/`;

  if (b.data.images.some((url) => !url.startsWith(imagePrefix))) {
    return fail("INVALID_IMAGES", "Invalid review photo URL", 422);
  }

  const session = await getCustomerSession();

  if (!session) {
    return fail(
      "AUTH_REQUIRED",
      "Please log in to submit a product review.",
      401,
    );
  }

  const conn = await getWebConnection();
  const O = OrderModel(conn);

  // Only customers with a delivered order containing this product can review.
  const verified = !!(await O.exists({
    [ORDER_FIELDS.customerId]: session.sub,
    [`${ORDER_FIELDS.items}.${ORDER_ITEM_FIELDS.sku}`]: b.data.sku,
    [ORDER_FIELDS.orderStatus]: "Delivered",
  }));

  if (!verified) {
    return fail(
      "REVIEW_NOT_ELIGIBLE",
      "You can submit a review only after your product order has been delivered.",
      403,
    );
  }

  const doc = await ReviewModel(conn).create({
    ...b.data,
    customerId: session.sub,
    isVerifiedPurchase: true,
    status: "pending",
  });

  return ok(
    {
      id: String(doc._id),
      status: "pending",
      message: "Your review has been submitted and is awaiting approval.",
    },
    undefined,
    { status: 201 },
  );
});
