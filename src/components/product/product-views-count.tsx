"use client";

import { Eye } from "lucide-react";
import { useProductViews } from "@/hooks/useProductViews";

export function ProductViewsCount({ sku, initial }: { sku: string; initial: number }) {
  const views = useProductViews(sku, initial);
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-muted sm:text-xs" aria-label={`${views.toLocaleString("en-IN")} views`}>
      <Eye aria-hidden="true" className="h-3 w-3" />
      {views.toLocaleString("en-IN")} views
    </span>
  );
}
