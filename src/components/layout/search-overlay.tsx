"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ProductCard } from "@/domain/types";
import { api } from "@/hooks/api";
import { Price } from "@/components/ui/price";
import { useUi } from "@/store/ui";
import { OrderItemImage } from "@/components/ui/order-item-image";
import { isBarcodeLike } from "@/lib/barcode-search";
import { toUpperCaseDescription } from "@/lib/utils";

export function SearchOverlay() {
  const open = useUi((s) => s.searchOpen);
  const setOpen = useUi((s) => s.setSearchOpen);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => ref.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
    setQ("");
    setDebounced("");
  }, [open]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isFetching } = useQuery({
    queryKey: ["search", debounced],
    queryFn: async () => (await api<ProductCard[]>(`/api/v1/products?q=${encodeURIComponent(debounced)}&limit=6`)).data,
    enabled: debounced.length >= 2 && open,
    placeholderData: keepPreviousData,
  });
  const waitingForCurrentQuery = q.trim().length >= 2 && (q.trim() !== debounced || isFetching);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[65] bg-ink/40" onClick={() => setOpen(false)}>
      <div className="mx-auto mt-[10vh] w-[92%] max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <form
          className="flex items-center gap-3 border-b border-line px-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) {
              router.push(`/search?q=${encodeURIComponent(q.trim())}`);
              setOpen(false);
            }
          }}
        >
          <Search className="h-5 w-5 text-muted" />
          <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sarees, fabrics, weaves, colours…" className="h-14 flex-1 bg-transparent text-base focus:outline-none" />
          <button type="button" onClick={() => setOpen(false)} aria-label="Close"><X className="h-5 w-5" /></button>
        </form>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {debounced.length < 2 && <p className="p-4 text-sm text-muted">Try “Kanchipuram”, “Yanai”, “linen” or a colour.</p>}
          {waitingForCurrentQuery && <p className="p-4 text-sm text-muted">Searching…</p>}
          {!waitingForCurrentQuery && data?.length === 0 && (
            <p className="p-4 text-sm text-muted">
              {isBarcodeLike(debounced)
                ? "No product found for this barcode."
                : `No products match “${debounced}”.`}
            </p>
          )}
          {q.trim().length >= 2 && data?.map((p) => (
            <Link
              key={p.id}
              href={p.source === "erp" && p.images[0]
                ? `/products/${p.slug}`
                : `/products/${p.slug}?comingSoon=1&code=${encodeURIComponent(p.sku)}`}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-lg p-2 hover:bg-maroon/5"
            >
              <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-md bg-line">
                <OrderItemImage src={p.images[0]} sku={p.sku} fallbackSources={p.images.slice(1)} alt={`Code ${p.sku}`} fill sizes="48px" compact />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium uppercase tracking-wide">Code {p.sku}</p>
                {(p.printDescription?.trim() || p.fabric) && (
                  <p className="line-clamp-2 break-words text-xs text-muted">
                    {p.printDescription?.trim() ? toUpperCaseDescription(p.printDescription.trim()) : p.fabric}
                  </p>
                )}
              </div>
              <Price amount={p.pricing.sellingPrice} size="sm" />
            </Link>
          ))}
          {!waitingForCurrentQuery && data && data.length > 0 && (
            <Link href={`/search?q=${encodeURIComponent(debounced)}`} onClick={() => setOpen(false)} className="block p-3 text-center text-sm font-semibold text-maroon hover:underline">
              See all results →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
