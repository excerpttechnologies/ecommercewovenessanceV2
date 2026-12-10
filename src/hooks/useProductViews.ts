"use client";

import { useCallback, useSyncExternalStore } from "react";
import { getProductViewSnapshot, subscribeToProductViews } from "@/lib/product-view-store";

export function useProductViews(sku: string, initial: number): number {
  const subscribe = useCallback(
    (listener: () => void) => subscribeToProductViews(sku, listener),
    [sku],
  );
  const getSnapshot = useCallback(() => getProductViewSnapshot(sku, initial), [sku, initial]);
  const getServerSnapshot = useCallback(() => initial, [initial]);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
