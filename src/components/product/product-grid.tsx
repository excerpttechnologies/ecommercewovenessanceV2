import type { ProductCard as Card } from "@/domain/types";
import { ProductCard } from "./product-card";

export function ProductGrid({ items, cols = 4, priorityCount = 0, hideProductName = false }: { items: Card[]; cols?: 3 | 4 | 5; priorityCount?: number; hideProductName?: boolean }) {
  const grid = cols === 3 ? "lg:grid-cols-3" : cols === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4";
  return (
    <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 ${grid}`}>
      {items.map((p, i) => (
        <ProductCard key={p.id} p={p} priority={i < priorityCount} hideProductName={hideProductName} />
      ))}
    </div>
  );
}
