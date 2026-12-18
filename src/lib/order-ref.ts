/**
 * Clean URL slug for order/invoice pages without `/` path-segment issues:
 * `WE/26/01019` -> `WE-26-01019`. Unbilled orders fall back to `order.orderNo`.
 */
export function orderUrlSlug(order: { orderNo: string; erpInvoiceNo?: string | null }): string {
  const bill = typeof order.erpInvoiceNo === "string" ? order.erpInvoiceNo.trim() : "";
  return bill ? bill.replace(/\//g, "-") : order.orderNo;
}

/**
 * Resolve any incoming `[orderNo]` URL/API segment (`WE-26-01019`, `WE/26/01019`, or legacy
 * `WE-20261218-0001`) back to its MongoDB `orders` document.
 */
export function orderLookupFilter(param: string): Record<string, unknown> {
  const raw = decodeURIComponent(String(param ?? "")).trim();
  const slashVariant = /^([A-Za-z]+)-(\d{2})-(\d+)$/.test(raw)
    ? raw.replace(/^([A-Za-z]+)-(\d{2})-(\d+)$/, "$1/$2/$3")
    : null;
  const candidates = Array.from(new Set([raw, ...(slashVariant ? [slashVariant] : [])].filter(Boolean)));
  const orClauses: Record<string, unknown>[] = [];
  for (const value of candidates) {
    orClauses.push({ orderNo: value }, { erpInvoiceNo: value });
  }
  return orClauses.length <= 1 ? (orClauses[0] ?? { orderNo: raw }) : { $or: orClauses };
}
