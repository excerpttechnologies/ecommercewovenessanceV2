// "use client";

// import Link from "next/link";
// import Image from "next/image";
// import {
//   ChevronLeft,
//   ChevronRight,
//   ShoppingBag,
//   Quote,
//   Star,
// } from "lucide-react";
// import { useCallback, useEffect, useRef, useState } from "react";
// import { cn, isRemoteImageSource } from "@/lib/utils";

// /** Scroll-snap row with arrow buttons and page dots. Children are the slides. */
// function useRail(count: number) {
//   const ref = useRef<HTMLDivElement>(null);

//   const [state, setState] = useState({
//     page: 0,
//     pages: 1,
//     start: true,
//     end: true,
//   });

//   const measure = useCallback(() => {
//     const el = ref.current;
//     if (!el) return;

//     const pages = Math.max(
//       1,
//       Math.ceil(el.scrollWidth / el.clientWidth - 0.05)
//     );

//     const page = Math.min(
//       pages - 1,
//       Math.round(el.scrollLeft / el.clientWidth)
//     );

//     setState({
//       page,
//       pages,
//       start: el.scrollLeft <= 4,
//       end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
//     });
//   }, []);

//   useEffect(() => {
//     const el = ref.current;
//     if (!el) return;

//     measure();

//     el.addEventListener("scroll", measure, { passive: true });
//     window.addEventListener("resize", measure);

//     return () => {
//       el.removeEventListener("scroll", measure);
//       window.removeEventListener("resize", measure);
//     };
//   }, [measure, count]);

//   const go = (dir: number) =>
//     ref.current?.scrollBy({
//       left: dir * ref.current.clientWidth,
//       behavior: "smooth",
//     });

//   const toPage = (p: number) =>
//     ref.current?.scrollTo({
//       left: p * ref.current.clientWidth,
//       behavior: "smooth",
//     });

//   return { ref, ...state, go, toPage };
// }

// function Arrows({
//   start,
//   end,
//   go,
//   label,
//   outside,
// }: {
//   start: boolean;
//   end: boolean;
//   go: (d: number) => void;
//   label: string;
//   outside?: boolean;
// }) {
//   const base =
//     "absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full shadow-[0_10px_24px_-12px_rgba(122,18,56,0.6)] transition-all hover:scale-105 disabled:pointer-events-none disabled:opacity-40 sm:flex";

//   return (
//     <>
//       <button
//         type="button"
//         onClick={() => go(-1)}
//         disabled={start}
//         aria-label={`Previous ${label}`}
//         className={cn(
//           base,
//           "bg-white text-olive hover:text-maroon",
//           outside ? "-left-2 lg:-left-6" : "left-2"
//         )}
//       >
//         <ChevronLeft className="h-5 w-5" />
//       </button>

//       <button
//         type="button"
//         onClick={() => go(1)}
//         disabled={end}
//         aria-label={`Next ${label}`}
//         className={cn(
//           base,
//           "bg-maroon text-white hover:bg-gold",
//           outside ? "-right-2 lg:-right-6" : "right-2"
//         )}
//       >
//         <ChevronRight className="h-5 w-5" />
//       </button>
//     </>
//   );
// }

// export interface TestimonialCard {
//   id: string;
//   name: string;
//   city?: string | null;
//   rating?: number | null;
//   text: string;
//   image?: string | null;
// }

// export function TestimonialCarousel({
//   items,
// }: {
//   items: TestimonialCard[];
// }) {
//   const rail = useRail(items.length);

//   return (
//     <div>
//       <div className="relative">
//         <Arrows
//           start={rail.start}
//           end={rail.end}
//           go={rail.go}
//           label="reviews"
//           outside
//         />

//         <div
//           ref={rail.ref}
//           className="we-scroller -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 py-3 sm:mx-6 sm:px-0"
//         >
//           {items.map((t) => (
//             <figure
//               key={t.id}
//               className="relative w-[86%] shrink-0 snap-start overflow-hidden rounded-xl border border-black/[0.05] bg-white p-5 shadow-[0_10px_28px_-22px_rgba(122,18,56,0.4)] sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)]"
//             >
//               <Quote
//                 className="absolute right-5 top-5 h-8 w-8 rotate-180 fill-maroon/10 text-maroon/10"
//                 aria-hidden
//               />

//               <div className="flex items-center gap-4">
//                 {t.image ? (
//                   <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full ring-4 ring-maroon/10">
//                     <Image
//                       src={t.image}
//                       alt=""
//                       fill
//                       unoptimized={isRemoteImageSource(t.image)}
//                       sizes="48px"
//                       className="object-cover"
//                     />
//                   </span>
//                 ) : (
//                   <span
//                     className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-maroon to-gold font-display text-xl text-white ring-4 ring-maroon/10"
//                     aria-hidden
//                   >
//                     {t.name.trim().charAt(0).toUpperCase()}
//                   </span>
//                 )}

//                 <div
//                   className="flex gap-1 text-amber-400"
//                   aria-label={`${t.rating ?? 5} out of 5 stars`}
//                 >
//                   {Array.from({ length: t.rating ?? 5 }).map((_, i) => (
//                     <Star
//                       key={i}
//                       className="h-4 w-4 fill-amber-400"
//                     />
//                   ))}
//                 </div>
//               </div>

//               <blockquote className="relative mt-4 text-sm leading-relaxed text-ink/80">
//                 “{t.text}”
//               </blockquote>

//               <figcaption className="relative mt-4 flex items-center gap-3 text-[13px]">
//                 <span className="font-semibold text-olive">{t.name}</span>

//                 {t.city && (
//                   <>
//                     <span className="h-4 w-px bg-maroon/40" />
//                     <span className="text-muted">{t.city}</span>
//                   </>
//                 )}
//               </figcaption>
//             </figure>
//           ))}
//         </div>
//       </div>

//       {rail.pages > 1 && (
//         <div className="mt-6 flex justify-center gap-2.5">
//           {Array.from({ length: rail.pages }).map((_, i) => (
//             <button
//               key={i}
//               type="button"
//               onClick={() => rail.toPage(i)}
//               aria-label={`Show reviews page ${i + 1}`}
//               aria-current={i === rail.page}
//               className={cn(
//                 "h-3 w-3 rounded-full transition-all",
//                 i === rail.page
//                   ? "bg-maroon"
//                   : "bg-maroon/15 hover:bg-maroon/35"
//               )}
//             />
//           ))}
//         </div>
//       )}
//     </div>
//   );
// }

// /** Individual Instagram product with its own product detail URL. */
// export interface InstagramProductItem {
//   src: string;
//   href: string;
//   alt: string;
// }

// /** Instagram product carousel. Each image opens its corresponding product page. */
// export function InstagramCarousel({
//   items,
// }: {
//   items: InstagramProductItem[];
// }) {
//   const rail = useRail(items.length);

//   if (!items.length) return null;

//   return (
//     <div className="relative">
//       <Arrows
//         start={rail.start}
//         end={rail.end}
//         go={rail.go}
//         label="products"
//         outside
//       />

//       <div
//         ref={rail.ref}
//         className="we-scroller -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 sm:mx-8 sm:px-0 lg:mx-12"
//       >
//         {items.map((item, i) => (
//   <Link
//     key={`${item.src}-${i}`}
//     href={item.href}
//     aria-label={`View ${item.alt}`}
//     className="group relative block aspect-[5/4] w-[70%] shrink-0 snap-start overflow-hidden rounded-lg bg-line sm:w-[calc(33.333%-8px)] lg:w-[calc(16.666%-10px)]"
//   >
//     <Image
//       src={item.src}
//       alt={item.alt}
//       fill
//       unoptimized={isRemoteImageSource(item.src)}
//       sizes="(min-width: 1024px) 16vw, (min-width: 640px) 33vw, 70vw"
//       className="object-cover transition-transform duration-500 group-hover:scale-105"
//     />
//     <span className="absolute inset-x-3 bottom-3 flex translate-y-3 items-center justify-center gap-2 rounded-full bg-maroon px-4 py-2.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
//       <ShoppingBag className="h-4 w-4" />
//       View Product
//     </span>
//   </Link>
// ))}
//       </div>
//     </div>
//   );
// }

// "use client";

// import Link from "next/link";
// import Image from "next/image";
// import { usePathname } from "next/navigation";
// import {
//   ChevronLeft,
//   ChevronRight,
//   ShoppingBag,
//   Quote,
//   Star,
//   Instagram,
//   Loader2,
// } from "lucide-react";
// import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
// import { NavigationLoadingOverlay } from "@/components/ui/navigation-loading-overlay";
// import { cn, isRemoteImageSource } from "@/lib/utils";

// /** Scroll-snap row with arrow buttons and page dots. Children are the slides. */
// function useRail(count: number) {
//   const ref = useRef<HTMLDivElement>(null);

//   const [state, setState] = useState({
//     page: 0,
//     pages: 1,
//     start: true,
//     end: true,
//   });

//   const measure = useCallback(() => {
//     const el = ref.current;
//     if (!el) return;

//     const pages = Math.max(
//       1,
//       Math.ceil(el.scrollWidth / el.clientWidth - 0.05)
//     );

//     const page = Math.min(
//       pages - 1,
//       Math.round(el.scrollLeft / el.clientWidth)
//     );

//     setState({
//       page,
//       pages,
//       start: el.scrollLeft <= 4,
//       end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
//     });
//   }, []);

//   useEffect(() => {
//     const el = ref.current;
//     if (!el) return;

//     measure();

//     el.addEventListener("scroll", measure, { passive: true });
//     window.addEventListener("resize", measure);

//     return () => {
//       el.removeEventListener("scroll", measure);
//       window.removeEventListener("resize", measure);
//     };
//   }, [measure, count]);

//   const go = (dir: number) =>
//     ref.current?.scrollBy({
//       left: dir * ref.current.clientWidth,
//       behavior: "smooth",
//     });

//   const toPage = (p: number) =>
//     ref.current?.scrollTo({
//       left: p * ref.current.clientWidth,
//       behavior: "smooth",
//     });

//   return { ref, ...state, go, toPage };
// }

// function Arrows({
//   start,
//   end,
//   go,
//   label,
//   outside,
// }: {
//   start: boolean;
//   end: boolean;
//   go: (d: number) => void;
//   label: string;
//   outside?: boolean;
// }) {
//   const base =
//     "absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full shadow-[0_10px_24px_-12px_rgba(122,18,56,0.6)] transition-all hover:scale-105 disabled:pointer-events-none disabled:opacity-40 sm:flex";

//   return (
//     <>
//       <button
//         type="button"
//         onClick={() => go(-1)}
//         disabled={start}
//         aria-label={`Previous ${label}`}
//         className={cn(
//           base,
//           "bg-white text-olive hover:text-maroon",
//           outside ? "-left-2 lg:-left-6" : "left-2"
//         )}
//       >
//         <ChevronLeft className="h-5 w-5" />
//       </button>

//       <button
//         type="button"
//         onClick={() => go(1)}
//         disabled={end}
//         aria-label={`Next ${label}`}
//         className={cn(
//           base,
//           "bg-maroon text-white hover:bg-gold",
//           outside ? "-right-2 lg:-right-6" : "right-2"
//         )}
//       >
//         <ChevronRight className="h-5 w-5" />
//       </button>
//     </>
//   );
// }

// export interface TestimonialCard {
//   id: string;
//   name: string;
//   city?: string | null;
//   rating?: number | null;
//   text: string;
//   image?: string | null;
// }

// export function TestimonialCarousel({
//   items,
// }: {
//   items: TestimonialCard[];
// }) {
//   const rail = useRail(items.length);

//   return (
//     <div>
//       <div className="relative">
//         <Arrows
//           start={rail.start}
//           end={rail.end}
//           go={rail.go}
//           label="reviews"
//           outside
//         />

//         <div
//           ref={rail.ref}
//           className="we-scroller -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 py-3 sm:mx-6 sm:px-0"
//         >
//           {items.map((t) => (
//             <figure
//               key={t.id}
//               className="relative w-[86%] shrink-0 snap-start overflow-hidden rounded-xl border border-black/[0.05] bg-white p-5 shadow-[0_10px_28px_-22px_rgba(122,18,56,0.4)] sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)]"
//             >
//               <Quote
//                 className="absolute right-5 top-5 h-8 w-8 rotate-180 fill-maroon/10 text-maroon/10"
//                 aria-hidden
//               />

//               <div className="flex items-center gap-4">
//                 {t.image ? (
//                   <span
//   className="relative flex h-12 w-12 shrink-0 items-center justify-center
//     overflow-hidden rounded-full bg-[#c81767]
//     text-xl font-semibold text-white
//     ring-4 ring-[#f8dce8]"
//   aria-label={`Avatar for ${t.name}`}
// >
//   {t.name?.trim().charAt(0).toUpperCase() || "?"}
// </span>
//                 ) : (
//                   <span
//                     className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-maroon to-gold font-display text-xl text-white ring-4 ring-maroon/10"
//                     aria-hidden
//                   >
//                     {t.name.trim().charAt(0).toUpperCase()}
//                   </span>
//                 )}

//                 <div
//                   className="flex gap-1 text-amber-400"
//                   aria-label={`${t.rating ?? 5} out of 5 stars`}
//                 >
//                   {Array.from({ length: t.rating ?? 5 }).map((_, i) => (
//                     <Star
//                       key={i}
//                       className="h-4 w-4 fill-amber-400"
//                     />
//                   ))}
//                 </div>
//               </div>

//               <blockquote className="relative mt-4 text-sm leading-relaxed text-ink/80">
//                 “{t.text}”
//               </blockquote>

//               <figcaption className="relative mt-4 flex items-center gap-3 text-[13px]">
//                 <span className="font-semibold text-olive">{t.name}</span>

//                 {t.city && (
//                   <>
//                     <span className="h-4 w-px bg-maroon/40" />
//                     <span className="text-muted">{t.city}</span>
//                   </>
//                 )}
//               </figcaption>
//             </figure>
//           ))}
//         </div>
//       </div>

//       {rail.pages > 1 && (
//         <div className="mt-6 flex justify-center gap-2.5">
//           {Array.from({ length: rail.pages }).map((_, i) => (
//             <button
//               key={i}
//               type="button"
//               onClick={() => rail.toPage(i)}
//               aria-label={`Show reviews page ${i + 1}`}
//               aria-current={i === rail.page}
//               className={cn(
//                 "h-3 w-3 rounded-full transition-all",
//                 i === rail.page
//                   ? "bg-maroon"
//                   : "bg-maroon/15 hover:bg-maroon/35"
//               )}
//             />
//           ))}
//         </div>
//       )}
//     </div>
//   );
// }

// /** Individual Instagram product with its own product detail URL. */
// export interface InstagramProductItem {
//   src: string;
//   href: string;
//   alt: string;
// }

// /** Instagram product carousel. Each image opens its corresponding product page. */
// export function InstagramCarousel({
//   items,
// }: {
//   items: InstagramProductItem[];
// }) {
//   const rail = useRail(items.length);
//   const pathname = usePathname();
//   const [loadingItem, setLoadingItem] = useState<{ href: string; label: string } | null>(null);

//   useEffect(() => {
//     setLoadingItem(null);
//   }, [pathname]);

//   useEffect(() => {
//     if (!loadingItem) return;
//     const timer = setTimeout(() => setLoadingItem(null), 12_000);
//     return () => clearTimeout(timer);
//   }, [loadingItem]);

//   if (!items.length) return null;

//   const handleCardClick = (e: MouseEvent<HTMLAnchorElement>, item: InstagramProductItem) => {
//     if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
//     if (!item.href.startsWith("/")) return;
//     setLoadingItem({ href: item.href, label: item.alt });
//   };

//   return (
//     <div className="relative">
//       <Arrows
//         start={rail.start}
//         end={rail.end}
//         go={rail.go}
//         label="products"
//         outside
//       />

//       <div
//         ref={rail.ref}
//         className="we-scroller -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 sm:mx-8 sm:px-0 lg:mx-12"
//       >
//         {items.map((item, i) => {
//           const isLoading = loadingItem?.href === item.href;
//           return (
//             <Link
//               key={`${item.src}-${i}`}
//               href={item.href}
//               aria-label={`View ${item.alt}`}
//               onClick={(e) => handleCardClick(e, item)}
//               className="group relative block aspect-[9/14] w-[62%] shrink-0 snap-start overflow-hidden rounded-2xl bg-line shadow-[0_14px_30px_-18px_rgba(122,18,56,0.55)] ring-1 ring-black/5 transition-all duration-500 hover:-translate-y-1 hover:shadow-[0_22px_40px_-18px_rgba(122,18,56,0.7)] sm:w-[calc(33.333%-8px)] lg:w-[calc(16.666%-10px)]"
//             >
//               <Image
//                 src={item.src}
//                 alt={item.alt}
//                 fill
//                 unoptimized={isRemoteImageSource(item.src)}
//                 sizes="(min-width: 1024px) 16vw, (min-width: 640px) 33vw, 62vw"
//                 className="object-cover transition-transform duration-700 group-hover:scale-105"
//               />
//               {/* soft shade at the bottom so the label stays readable */}
//               <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent" />
//               {/* Instagram icon on every card */}
//               <span className="absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-maroon shadow-md backdrop-blur-sm">
//                 <Instagram className="h-4 w-4" />
//               </span>
//               <span
//                 className={cn(
//                   "absolute inset-x-3 bottom-3 flex items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-lg backdrop-blur-sm transition-all duration-300",
//                   isLoading
//                     ? "translate-y-0 bg-maroon text-white"
//                     : "translate-y-2 bg-white/90 text-maroon group-hover:translate-y-0 group-hover:bg-maroon group-hover:text-white",
//                 )}
//               >
//                 {isLoading ? (
//                   <>
//                     <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
//                     Loading…
//                   </>
//                 ) : (
//                   <>
//                     <ShoppingBag className="h-4 w-4" />
//                     Shop Look
//                   </>
//                 )}
//               </span>
//             </Link>
//           );
//         })}
//       </div>
//       <NavigationLoadingOverlay label={loadingItem?.label ?? null} />
//     </div>
//   );
// }

"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  Quote,
  Star,
  Instagram,
  Loader2,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { NavigationLoadingOverlay } from "@/components/ui/navigation-loading-overlay";
import { cn, isRemoteImageSource } from "@/lib/utils";

/** Scroll-snap row with arrow buttons and page dots. Children are the slides. */
function useRail(count: number) {
  const ref = useRef<HTMLDivElement>(null);

  const [state, setState] = useState({
    page: 0,
    pages: 1,
    start: true,
    end: true,
    center: -1,
  });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;

    const pages = Math.max(
      1,
      Math.ceil(el.scrollWidth / el.clientWidth - 0.05),
    );

    const page = Math.min(
      pages - 1,
      Math.round(el.scrollLeft / el.clientWidth),
    );

    // Index of the card in the middle of the visible row (used to highlight one review).
    let center = -1;
    const first = el.children[0] as HTMLElement | undefined;
    const second = el.children[1] as HTMLElement | undefined;
    if (first && second) {
      const step = second.offsetLeft - first.offsetLeft;
      if (step > 0) {
        const gap = step - first.offsetWidth;
        const visible = Math.max(
          1,
          Math.floor((el.clientWidth + gap + 2) / step),
        );
        const firstIndex = Math.round(el.scrollLeft / step);
        if (visible === 1) center = firstIndex;
        else if (visible >= 3) center = firstIndex + 1;
        center = Math.min(center, el.children.length - 1);
      }
    }

    setState({
      page,
      pages,
      start: el.scrollLeft <= 4,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
      center,
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    measure();

    el.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);

    return () => {
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [measure, count]);

  const go = (dir: number) =>
    ref.current?.scrollBy({
      left: dir * ref.current.clientWidth,
      behavior: "smooth",
    });

  const toPage = (p: number) =>
    ref.current?.scrollTo({
      left: p * ref.current.clientWidth,
      behavior: "smooth",
    });

  return { ref, ...state, go, toPage };
}

function Arrows({
  start,
  end,
  go,
  label,
  outside,
}: {
  start: boolean;
  end: boolean;
  go: (d: number) => void;
  label: string;
  outside?: boolean;
}) {
  const base =
    "absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full shadow-[0_10px_24px_-12px_rgba(122,18,56,0.6)] transition-all hover:scale-105 disabled:pointer-events-none disabled:opacity-40 sm:flex";

  return (
    <>
      <button
        type="button"
        onClick={() => go(-1)}
        disabled={start}
        aria-label={`Previous ${label}`}
        className={cn(
          base,
          "bg-white text-olive hover:text-maroon",
          outside ? "-left-2 lg:-left-6" : "left-2",
        )}
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <button
        type="button"
        onClick={() => go(1)}
        disabled={end}
        aria-label={`Next ${label}`}
        className={cn(
          base,
          "bg-maroon text-white hover:bg-gold",
          outside ? "-right-2 lg:-right-6" : "right-2",
        )}
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </>
  );
}

export interface TestimonialCard {
  id: string;
  name: string;
  city?: string | null;
  rating?: number | null;
  text: string;
  image?: string | null;
}

export function TestimonialCarousel({ items }: { items: TestimonialCard[] }) {
  const rail = useRail(items.length);

  return (
    <div>
      <div className="relative">
        <Arrows
          start={rail.start}
          end={rail.end}
          go={rail.go}
          label="reviews"
          outside
        />

        <div
          ref={rail.ref}
          className="we-scroller -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-6 pt-9 sm:mx-6 sm:px-0 lg:gap-7"
        >
          {items.map((t, i) => {
            const featured = i === rail.center;
            return (
              <figure
                key={t.id}
                className={cn(
                  "relative w-[86%] shrink-0 snap-start rounded-2xl border bg-white p-5 transition-all duration-300 sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-3.5rem)/3)] lg:p-6",
                  featured
                    ? "border-maroon shadow-[0_22px_44px_-22px_rgba(219,26,114,0.6)] ring-1 ring-maroon/25"
                    : "border-white shadow-[0_14px_32px_-24px_rgba(122,18,56,0.5)]",
                )}
              >
                {featured && (
                  <span className="absolute -top-4 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-maroon px-4 py-1.5 text-[13px] font-semibold text-white shadow-[0_10px_22px_-10px_rgba(219,26,114,0.9)]">
                    <Star
                      className="h-3.5 w-3.5 fill-amber-300 text-amber-300"
                      aria-hidden
                    />
                    Most Loved
                  </span>
                )}

                {/* soft pink wave in the bottom-right corner */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
                >
                  <svg
                    viewBox="0 0 160 64"
                    preserveAspectRatio="none"
                    className="absolute bottom-0 right-0 h-16 w-40 text-maroon/[0.09]"
                  >
                    <path d="M0 64C38 62 72 24 160 0V64Z" fill="currentColor" />
                  </svg>
                </span>

                <Quote
                  className="absolute right-5 top-5 h-8 w-8 rotate-180 fill-maroon/20 text-maroon/20"
                  aria-hidden
                />

                <div className="relative flex items-center gap-4">
                  <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#d6186e] font-display text-xl font-semibold text-white"
                    aria-label={`Avatar for ${t.name}`}
                  >
                    {t.name?.trim().charAt(0).toUpperCase() || "?"}
                  </span>

                  <div
                    className="flex gap-1 text-amber-400"
                    aria-label={`${t.rating ?? 5} out of 5 stars`}
                  >
                    {Array.from({ length: t.rating ?? 5 }).map((_, k) => (
                      <Star
                        key={k}
                        className="h-[18px] w-[18px] fill-amber-400"
                      />
                    ))}
                  </div>
                </div>

                <blockquote className="relative mt-4 line-clamp-5 text-[15px] leading-relaxed text-ink/85">
                  “{t.text}”
                </blockquote>

                <figcaption className="relative mt-4 flex items-center gap-3 text-[15px]">
                  <span className="font-semibold text-ink">{t.name}</span>

                  {t.city && (
                    <>
                      <span className="h-4 w-px bg-maroon/40" />
                      <span className="text-muted">{t.city}</span>
                    </>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>

      {rail.pages > 1 && (
        <div className="mt-2 flex justify-center gap-3">
          {Array.from({ length: rail.pages }).map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => rail.toPage(i)}
              aria-label={`Show reviews page ${i + 1}`}
              aria-current={i === rail.page}
              className={cn(
                "h-3 w-3 rounded-full transition-all",
                i === rail.page
                  ? "bg-maroon"
                  : "bg-maroon/20 hover:bg-maroon/40",
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Individual Instagram product with its own product detail URL. */
export interface InstagramProductItem {
  src: string;
  href: string;
  alt: string;
}

/** Instagram product carousel. Each image opens its corresponding product page. */
export function InstagramCarousel({
  items,
}: {
  items: InstagramProductItem[];
}) {
  const rail = useRail(items.length);
  const pathname = usePathname();
  const [loadingItem, setLoadingItem] = useState<{
    href: string;
    label: string;
  } | null>(null);

  useEffect(() => {
    setLoadingItem(null);
  }, [pathname]);

  useEffect(() => {
    if (!loadingItem) return;
    const timer = setTimeout(() => setLoadingItem(null), 12_000);
    return () => clearTimeout(timer);
  }, [loadingItem]);

  if (!items.length) return null;

  const handleCardClick = (
    e: MouseEvent<HTMLAnchorElement>,
    item: InstagramProductItem,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
      return;
    if (!item.href.startsWith("/")) return;
    setLoadingItem({ href: item.href, label: item.alt });
  };

  return (
    <div className="relative">
      <Arrows
        start={rail.start}
        end={rail.end}
        go={rail.go}
        label="products"
        outside
      />

      <div
        ref={rail.ref}
        className="we-scroller -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 sm:mx-8 sm:px-0 lg:mx-12"
      >
        {items.map((item, i) => {
          const isLoading = loadingItem?.href === item.href;
          return (
            <Link
              key={`${item.src}-${i}`}
              href={item.href}
              aria-label={`View ${item.alt}`}
              onClick={(e) => handleCardClick(e, item)}
              className="group relative block aspect-[9/14] w-[62%] shrink-0 snap-start overflow-hidden rounded-2xl bg-line shadow-[0_14px_30px_-18px_rgba(122,18,56,0.55)] ring-1 ring-black/5 transition-all duration-500 hover:-translate-y-1 hover:shadow-[0_22px_40px_-18px_rgba(122,18,56,0.7)] sm:w-[calc(33.333%-8px)] lg:w-[calc(16.666%-10px)]"
            >
              <Image
                src={item.src}
                alt={item.alt}
                fill
                unoptimized={isRemoteImageSource(item.src)}
                sizes="(min-width: 1024px) 16vw, (min-width: 640px) 33vw, 62vw"
                className="object-cover transition-transform duration-700 group-hover:scale-105"
              />
              {/* soft shade at the bottom so the label stays readable */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent"
              />
              {/* Instagram icon on every card */}
              <span className="absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-maroon shadow-md backdrop-blur-sm">
                <Instagram className="h-4 w-4" />
              </span>
              <span
                className={cn(
                  "absolute inset-x-3 bottom-3 flex items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-lg backdrop-blur-sm transition-all duration-300",
                  isLoading
                    ? "translate-y-0 bg-maroon text-white"
                    : "translate-y-2 bg-white/90 text-maroon group-hover:translate-y-0 group-hover:bg-maroon group-hover:text-white",
                )}
              >
                {isLoading ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Loading…
                  </>
                ) : (
                  <>
                    <ShoppingBag className="h-4 w-4" />
                    Shop Look
                  </>
                )}
              </span>
            </Link>
          );
        })}
      </div>
      <NavigationLoadingOverlay label={loadingItem?.label ?? null} />
    </div>
  );
}
