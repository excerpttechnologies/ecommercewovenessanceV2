import { z } from "zod";
import { parseBody } from "@/lib/api/body";
import { handler, ok } from "@/lib/api/response";
import { incrementProductViews } from "@/lib/product-views";

export const dynamic = "force-dynamic";

export const POST = handler(async (req: Request) => {
  const body = await parseBody(req, z.object({
    sku: z.string().trim().min(1).max(100),
  }));
  if (!body.ok) return body.res;
  const views = await incrementProductViews(body.data.sku);
  return ok({ sku: body.data.sku, views });
});
