import type { NextRequest } from "next/server";
import { fail, handler, ok } from "@/lib/api/response";
import { requireAdmin } from "@/lib/auth";
import { getInvoice, issueInvoice } from "@/lib/invoice/build";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ orderNo: string }> };

/** Read the invoice already issued for this order. Never creates one. */
export const GET = handler(async (_req: NextRequest, ctx: Ctx) => {
  await requireAdmin("orders:read");
  const { orderNo } = await ctx.params;
  const invoice = await getInvoice(orderNo);
  if (!invoice) return fail("NOT_FOUND", "No invoice has been generated for this order yet.", 404);
  return ok(invoice);
});

/** Generate the invoice. Idempotent: an existing invoice is returned as-is. */
export const POST = handler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireAdmin("orders:write");
  const { orderNo } = await ctx.params;
  const { invoice, created } = await issueInvoice(orderNo, session.email);
  return ok(
    { invoiceNo: invoice.invoiceNo, orderNo: invoice.orderNo, invoiceDate: invoice.invoiceDate, url: `/admin/invoice/${encodeURIComponent(orderNo)}` },
    { created },
    { status: created ? 201 : 200 },
  );
});
