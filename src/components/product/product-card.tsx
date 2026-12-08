"use client";
import Image from "next/image";
import Link from "next/link";
import type { ProductCard as Card } from "@/domain/types";
import { useCart } from "@/hooks/useCart";
import { isRemoteImageSource, toUpperCaseDescription } from "@/lib/utils";
import { ComingSoonImage } from "@/components/ui/coming-soon-image";
import { Price } from "@/components/ui/price";
import { WishlistButton } from "./wishlist-button";
import { ProductCardQuantitySelector } from "./ProductCardQuantitySelector";
import { ProductViewsCount } from "./product-views-count";
import { visibleProductName } from "@/lib/product-display-name";

export function ProductCard({ p, priority, hideProductName = false }: { p: Card; priority?: boolean; hideProductName?: boolean }) {
  const { add } = useCart();
  const out = p.stock.status === "out_of_stock";
  const [img1, img2] = p.images;
  const productName = visibleProductName(p.web?.cardTitle) ?? visibleProductName(p.name);
  const printDescription = p.printDescription?.trim();
  const cardDescription =
    (printDescription ? toUpperCaseDescription(printDescription) : undefined)
    || p.web?.cardDescription?.trim()
    || [p.fabric, p.color].filter(Boolean).join(" · ");
  const showErpImages = p.source === "erp";
  const productHref = !(showErpImages && img1)
    ? `/products/${p.slug}?comingSoon=1&code=${encodeURIComponent(p.sku)}`
    : `/products/${p.slug}`;
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white transition-shadow hover:shadow-lift">
      <Link href={productHref} className="block">
        <div className="we-shine relative aspect-[4/5] overflow-hidden bg-line">
          {showErpImages && img1 ? <Image src={img1} alt={hideProductName ? `Code ${p.sku}` : productName ?? ""} fill priority={priority} unoptimized={isRemoteImageSource(img1)} sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw" className={`object-cover transition-opacity duration-700 ${img2 ? "group-hover:opacity-0" : ""}`} /> : <ComingSoonImage className="absolute inset-0" />}
          {showErpImages && img2 && <Image src={img2} alt="" fill unoptimized={isRemoteImageSource(img2)} sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw" className="object-cover opacity-0 transition-opacity duration-700 group-hover:opacity-100" />}
          <div className="absolute left-2 top-2 flex flex-col gap-1">
            {p.isNewArrival && <span className="rounded-full bg-maroon px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">New</span>}
            {p.pricing.discountPercent > 0 && <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-maroon shadow-card">{p.pricing.discountPercent}% off</span>}
            {p.stock.status === "low_stock" && <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">Only {p.stock.qty} left</span>}
          </div>
          {out && <div className="absolute inset-x-0 bottom-0 bg-ink/75 py-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-white">Sold out</div>}
        </div>
      </Link>
      <div className="absolute right-2 top-2">
        <WishlistButton sku={p.sku} />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Code {p.sku}</p>
          {!hideProductName && productName && <Link href={productHref} className="line-clamp-2 text-sm font-medium leading-snug text-olive hover:text-maroon">{productName}</Link>}
          {cardDescription && <p className="mt-1 break-words text-[11px] leading-snug text-muted">{cardDescription}</p>}
          <Price amount={p.pricing.sellingPrice} mrp={p.pricing.mrp} size="sm" className="mt-1.5" />
          <div className="mt-1.5 flex items-center justify-end gap-1">
            <ProductViewsCount sku={p.sku} initial={p.views ?? 100} />
          </div>
        </div>
        <ProductCardQuantitySelector
          sku={p.sku}
          maxQty={p.stock.qty > 0 ? p.stock.qty : undefined}
          uom={p.uom}
          uomType={p.uomType}
          onAdd={(qty) => add.mutate({ sku: p.sku, qty })}
          disabled={out}
          adding={add.isPending && add.variables?.sku === p.sku}
        />
      </div>
    </article>
  );
}
