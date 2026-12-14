import type { NextRequest } from "next/server";
import { handler, ok } from "@/lib/api/response";
import { requireAdmin } from "@/lib/auth";
import { getWebConnection } from "@/lib/db";
import { ReviewModel } from "@/models/web/commerce.models";

export const dynamic = "force-dynamic";

  export const GET = handler(async (req: NextRequest) => {
  await requireAdmin("reviews:moderate");

  const params = req.nextUrl.searchParams;
  const page = Math.max(1, Number(params.get("page") || 1));
  const limit = Math.min(100, Math.max(1, Number(params.get("limit") || 20)));
  const status = params.get("status") || "pending";
  const q = (params.get("q") || "").trim();

  const filter: Record<string, unknown> = {};

  if (["pending", "approved", "rejected"].includes(status)) {
    filter.status = status;
  } else if (status !== "all") {
    filter.status = "pending";
  }

  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [
      { sku: regex },
      { customerName: regex },
      { title: regex },
      { body: regex },
    ];
  }

  const M = ReviewModel(await getWebConnection());
  const [items, total, pending, approved, rejected] = await Promise.all([
    M.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    M.countDocuments(filter),
    M.countDocuments({ status: "pending" }),
    M.countDocuments({ status: "approved" }),
    M.countDocuments({ status: "rejected" }),
  ]);

  return ok(
    items.map((r) => ({
      id: String(r._id),
      sku: r.sku,
      customerName: r.customerName,
      rating: r.rating,
      title: r.title || "",
      body: r.body,
      status: r.status,
      isVerifiedPurchase: r.isVerifiedPurchase,
      createdAt: r.createdAt,
    })),
    {
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      summary: { pending, approved, rejected },
      source: "mongodb",
    },
  );
});
