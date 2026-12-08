const counts = new Map<string, number>();
const listeners = new Map<string, Set<() => void>>();

export function getProductViewSnapshot(sku: string, initial: number): number {
  return counts.get(sku) ?? initial;
}

export function subscribeToProductViews(sku: string, listener: () => void): () => void {
  const subscribers = listeners.get(sku) ?? new Set<() => void>();
  subscribers.add(listener);
  listeners.set(sku, subscribers);
  return () => {
    subscribers.delete(listener);
    if (!subscribers.size) listeners.delete(sku);
  };
}

export function publishProductViews(sku: string, views: number): void {
  counts.set(sku, views);
  listeners.get(sku)?.forEach((listener) => listener());
}
