import type { NextRequest } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { parseBody } from "@/lib/api/body";
import { fail, handler, ok } from "@/lib/api/response";
import { requireAdmin } from "@/lib/auth";
import { getWebConnection } from "@/lib/db";
import { ReviewModel } from "@/models/web/commerce.models";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: NextRequest, context: Context) => {
  await requireAdmin("reviews:moderate");

  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) {
    return fail("VALIDATION_ERROR", "Invalid review ID", 400);
  }

  const body = await parseBody(
    req,
    z.object({
      status: z.enum(["pending", "approved", "rejected"]),
    }),
  );
  if (!body.ok) return body.res;

  const M = ReviewModel(await getWebConnection());
  const review = await M.findByIdAndUpdate(
    id,
    { $set: { status: body.data.status } },
    { new: true, runValidators: true },
  ).lean();

  if (!review) return fail("NOT_FOUND", "Review not found", 404);

  return ok({
    id: String(review._id),
    status: review.status,
  });
});

export const DELETE = handler(async (_req: NextRequest, context: Context) => {
  await requireAdmin("reviews:moderate");

  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) {
    return fail("VALIDATION_ERROR", "Invalid review ID", 400);
  }

  const M = ReviewModel(await getWebConnection());
  const review = await M.findByIdAndDelete(id).lean();

  if (!review) return fail("NOT_FOUND", "Review not found", 404);

  return ok({ id: String(review._id), deleted: true });
});
