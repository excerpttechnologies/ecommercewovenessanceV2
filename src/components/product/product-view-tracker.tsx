"use client";

import { useEffect, useRef } from "react";
import { publishProductViews } from "@/lib/product-view-store";

export function ProductViewTracker({ sku }: { sku: string }) {
  const tracked = useRef(false);

  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;

    void fetch("/api/v1/products/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ sku }),
    })
      .then(async (response) => {
        const result = await response.json() as {
          ok?: boolean;
          data?: { views?: number };
          error?: { message?: string };
        };
        if (!response.ok || !result.ok || !Number.isFinite(result.data?.views)) {
          throw new Error(result.error?.message ?? "Could not update product views.");
        }
        const views = result.data?.views;
        if (typeof views !== "number") throw new Error("The product views response was invalid.");
        publishProductViews(sku, views);
      })
      .catch((error: unknown) => {
        console.error("[product-views] failed to increment", error);
      });
  }, [sku]);

  return null;
}
