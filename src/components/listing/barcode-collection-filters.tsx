// "use client";

// import { Check, ChevronDown, Filter, Search, X } from "lucide-react";
// import { usePathname, useRouter, useSearchParams } from "next/navigation";
// import { useEffect, useState } from "react";
// import { createPortal } from "react-dom";

// import type { BarcodeFacets, FacetOption } from "@/domain/types";
// import { formatCategoryDisplayName } from "@/lib/add-on-categories";
// import { cn } from "@/lib/utils";

// type Props = {
//   facets: BarcodeFacets;
// };

// const PRICE_KEYS = ["priceMin", "priceMax"] as const;

// /** Shortcuts for the price input below; any custom range can still be typed. */
// const PRICE_RANGES = [
//   { label: "Under ₹1,000", min: "", max: "1000" },
//   { label: "₹1,000 – ₹2,500", min: "1000", max: "2500" },
//   { label: "₹2,500 – ₹5,000", min: "2500", max: "5000" },
//   { label: "₹5,000 – ₹10,000", min: "5000", max: "10000" },
//   { label: "Above ₹10,000", min: "10000", max: "" },
// ];

// /** Section headings share one type scale on the sidebar and in the mobile drawer. */
// const headingClass =
//   "font-heading text-[12.5px] font-semibold uppercase leading-5 tracking-[0.12em] text-olive";

// function useFilterUrl() {
//   const sp = useSearchParams();
//   const router = useRouter();
//   const pathname = usePathname();

//   const push = (next: URLSearchParams) =>
//     router.push(`${pathname}${next.size ? `?${next.toString()}` : ""}`, { scroll: false });

//   /** Set or clear several URL keys in one navigation (used by the price filter). */
//   const updateMany = (values: Record<string, string>) => {
//     const next = new URLSearchParams(sp.toString());
//     for (const [key, value] of Object.entries(values)) {
//       if (value) next.set(key, value);
//       else next.delete(key);
//     }
//     // Older links may still carry the removed category parameters.
//     if (values.group !== undefined) {
//       next.delete("subgroup");
//       next.delete("category");
//     }
//     next.delete("page");
//     push(next);
//   };

//   const update = (key: string, value: string) => updateMany({ [key]: value });

//   const clearAll = () => {
//     const next = new URLSearchParams();
//     for (const keep of ["sort", "view"]) {
//       const value = sp.get(keep);
//       if (value) next.set(keep, value);
//     }
//     push(next);
//   };

//   return { sp, update, updateMany, clearAll };
// }

// type Choice = {
//   key: string;
//   label: string;
//   options: FacetOption[];
//   selectionMode?: "single" | "multiple";
// };

// function facetChoices(facets: BarcodeFacets): Choice[] {
//   const choices: Choice[] = [];
//   const categories = [...(facets.subgroup ?? [])]
//     .sort((a, b) => b.count - a.count)
//     .map((option) => ({ ...option, label: formatCategoryDisplayName(option.label) }));
//   if (categories.length) {
//     choices.push({
//       key: "subgroup",
//       label: "Category",
//       options: categories,
//       selectionMode: "single",
//     });
//   }

//   const seenKeys = new Set<string>();
//   const builtInMap: Record<string, FacetOption[] | undefined> = {
//     weave: facets.weave,
//     fabric: facets.fabric,
//     craft: facets.craft,
//     occasion: facets.occasion,
//     color: facets.color,
//   };

//   for (const cf of facets.configuredFilters ?? []) {
//     const paramKey = cf.paramKey || cf.key;
//     const options = Object.hasOwn(builtInMap, cf.key)
//       ? builtInMap[cf.key] ?? []
//       : facets.dynamic?.[paramKey] ?? [];
//     if (!options.length || seenKeys.has(paramKey)) continue;
//     seenKeys.add(paramKey);
//     choices.push({
//       key: paramKey,
//       label: cf.label,
//       options,
//       selectionMode: cf.selectionMode ?? "multiple",
//     });
//   }

//   const fallbackOrder: Array<[string, string, FacetOption[] | undefined]> = [
//     ["fabric", "By Fabrics", facets.fabric],
//     ["weave", "By Weave", facets.weave],
//     ["craft", "By Craft", facets.craft],
//     ["occasion", "By Occasion", facets.occasion],
//     ["color", "By Colour", facets.color],
//   ];
//   if (!(facets.configuredFilters?.length)) {
//     for (const [key, label, opts] of fallbackOrder) {
//       if (opts?.length && !seenKeys.has(key)) {
//         seenKeys.add(key);
//         choices.push({ key, label, options: opts, selectionMode: "multiple" });
//       }
//     }
//   }

//   return choices;
// }

// /** Whole rupees only; anything else is treated as empty. */
// const cleanPrice = (value: FormDataEntryValue | null) => {
//   const raw = String(value ?? "").trim();
//   const n = Number(raw);
//   return raw !== "" && Number.isFinite(n) && n >= 0 ? String(Math.floor(n)) : "";
// };

// function PriceFilter({ onApply }: { onApply?: () => void }) {
//   const { sp, updateMany } = useFilterUrl();
//   const min = sp.get("priceMin") ?? "";
//   const max = sp.get("priceMax") ?? "";
//   const hasPrice = Boolean(min || max);

//   const apply = (nextMin: string, nextMax: string) => {
//     updateMany({ priceMin: nextMin, priceMax: nextMax });
//     onApply?.();
//   };

//   return (
//     <FilterGroup title="Price" defaultOpen>
//       <ul className="space-y-0.5">
//         <li>
//           <OptionRow label="All prices" active={!hasPrice} onClick={() => apply("", "")} />
//         </li>
//         {PRICE_RANGES.map((range) => (
//           <li key={range.label}>
//             <OptionRow
//               label={range.label}
//               active={Boolean(hasPrice) && min === range.min && max === range.max}
//               onClick={() => apply(range.min, range.max)}
//             />
//           </li>
//         ))}
//       </ul>

//       {/* key resets the typed values whenever the URL changes (quick range, clear all) */}
//       <form
//         key={`${min}-${max}`}
//         className="mt-3 flex items-center gap-2"
//         onSubmit={(event) => {
//           event.preventDefault();
//           const data = new FormData(event.currentTarget);
//           let lo = cleanPrice(data.get("min"));
//           let hi = cleanPrice(data.get("max"));
//           if (lo && hi && Number(lo) > Number(hi)) [lo, hi] = [hi, lo];
//           apply(lo, hi);
//         }}
//       >
//         <input
//           name="min"
//           type="number"
//           min={0}
//           inputMode="numeric"
//           defaultValue={min}
//           placeholder="Min ₹"
//           aria-label="Minimum price"
//           className="h-9 w-full min-w-0 rounded-md border border-line bg-white px-2.5 text-[13px] leading-5 text-ink placeholder:text-muted focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
//         />
//         <span className="text-[13px] text-muted" aria-hidden="true">
//           –
//         </span>
//         <input
//           name="max"
//           type="number"
//           min={0}
//           inputMode="numeric"
//           defaultValue={max}
//           placeholder="Max ₹"
//           aria-label="Maximum price"
//           className="h-9 w-full min-w-0 rounded-md border border-line bg-white px-2.5 text-[13px] leading-5 text-ink placeholder:text-muted focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
//         />
//         <button
//           type="submit"
//           className="h-9 shrink-0 rounded-md bg-maroon px-3 text-[12px] font-semibold uppercase tracking-wide text-white transition-colors hover:bg-gold"
//         >
//           Go
//         </button>
//       </form>
//     </FilterGroup>
//   );
// }

// /** Category + Price only; shared by the desktop sidebar and the mobile drawer. */
// function FilterBody({
//   choices,
//   total,
//   onApply,
// }: {
//   choices: Choice[];
//   total: number;
//   onApply?: () => void;
// }) {
//   const { sp, update } = useFilterUrl();

//   return (
//     <>
//       <form
//         key={sp.get("q") ?? ""}
//         className="relative mb-1 mt-2"
//         onSubmit={(event) => {
//           event.preventDefault();
//           update("q", String(new FormData(event.currentTarget).get("q") ?? "").trim());
//           onApply?.();
//         }}
//       >
//         <input
//           name="q"
//           defaultValue={sp.get("q") ?? ""}
//           placeholder="Search in this collection"
//           aria-label="Search products"
//           className="h-10 w-full rounded-md border border-line bg-white pl-3 pr-10 text-[13px] leading-5 text-ink placeholder:text-muted focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
//         />
//         <button
//           type="submit"
//           aria-label="Search"
//           className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-maroon/5 hover:text-maroon"
//         >
//           <Search className="h-4 w-4" aria-hidden="true" />
//         </button>
//       </form>

//       {choices.map(({ key, label, options, selectionMode }) => {
//         const selectedValues = sp
//           .getAll(key)
//           .flatMap((v) => v.split(","))
//           .map((v) => v.trim())
//           .filter(Boolean);
//         const selectedSet = new Set(selectedValues.map((v) => v.toLowerCase()));
//         const isMulti = selectionMode === "multiple";
//         const allLabel = label === "Category"
//           ? "All categories"
//           : label.toLowerCase().startsWith("by ")
//             ? `All ${label.slice(3).toLowerCase()}`
//             : `All ${label.toLowerCase()}`;
//         const toggleOption = (optionValue: string) => {
//           if (!isMulti) {
//             update(key, selectedSet.has(optionValue.toLowerCase()) ? "" : optionValue);
//             return;
//           }
//           const lower = optionValue.toLowerCase();
//           const next = selectedSet.has(lower)
//             ? selectedValues.filter((v) => v.toLowerCase() !== lower)
//             : [...selectedValues, optionValue];
//           update(key, next.join(","));
//         };
//         return (
//           <FilterGroup key={key} title={label} defaultOpen>
//             <ul className="space-y-0.5">
//               <li>
//                 <OptionRow
//                   label={allLabel}
//                   count={total}
//                   active={selectedValues.length === 0}
//                   onClick={() => update(key, "")}
//                 />
//               </li>
//               {options.map((option) => (
//                 <li key={option.value}>
//                   <OptionRow
//                     label={option.label}
//                     count={option.count}
//                     active={selectedSet.has(option.value.toLowerCase())}
//                     onClick={() => toggleOption(option.value)}
//                   />
//                 </li>
//               ))}
//             </ul>
//           </FilterGroup>
//         );
//       })}

//       <PriceFilter onApply={onApply} />
//     </>
//   );
// }

// /** Desktop (lg+) filter column beside the product grid; small screens use the drawer instead. */
// export function BarcodeFilterSidebar({ facets }: Props) {
//   const { sp, clearAll } = useFilterUrl();
//   const choices = facetChoices(facets);
//   const dynamicUrlKeys = Array.from(sp.keys()).filter((k) => k.startsWith("filter_"));
//   const activeCount = new Set([
//     ...PRICE_KEYS.filter((key) => sp.get(key)),
//     ...choices.map((choice) => choice.key).filter((key) => sp.get(key)),
//     ...dynamicUrlKeys.filter((key) => sp.get(key)),
//     ...(sp.get("q") ? ["q"] : []),
//   ]).size;

//   return (
//     <aside aria-label="Product filters" className="hidden lg:block">
//       <div className="sticky top-4 border border-line bg-white">
//         <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
//           <span className="flex items-center gap-2">
//             <Filter className="h-4 w-4 text-maroon" aria-hidden="true" />
//             <span className={headingClass}>Filters</span>
//             {activeCount > 0 && (
//               <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-maroon px-1 text-[10px] font-semibold leading-none text-white">
//                 {activeCount}
//               </span>
//             )}
//           </span>
//           <button
//             type="button"
//             onClick={clearAll}
//             disabled={!activeCount}
//             className="text-[11px] font-semibold uppercase tracking-[0.08em] text-maroon transition-colors hover:text-gold disabled:cursor-default disabled:text-muted disabled:opacity-60"
//           >
//             Clear all
//           </button>
//         </div>
//         <div className="we-scroller max-h-[calc(100vh-4.5rem)] overflow-y-auto px-4 pb-2 pt-1">
//           <FilterBody choices={choices} total={facets.total} />
//         </div>
//       </div>
//     </aside>
//   );
// }

// /**
//  * Small-screen entry point: a Filters button that opens the same Category and
//  * Price sections in a drawer. Nothing renders beside it on desktop.
//  */
// export function BarcodeCollectionFilters({ facets }: Props) {
//   const { sp, clearAll } = useFilterUrl();
//   const [open, setOpen] = useState(false);
//   const [mounted, setMounted] = useState(false);
//   useEffect(() => setMounted(true), []);

//   const choices = facetChoices(facets);
//   const dynamicUrlKeys = Array.from(sp.keys()).filter((k) => k.startsWith("filter_"));
//   const activeCount = new Set([
//     ...PRICE_KEYS.filter((key) => sp.get(key)),
//     ...choices.map((choice) => choice.key).filter((key) => sp.get(key)),
//     ...dynamicUrlKeys.filter((key) => sp.get(key)),
//     ...(sp.get("q") ? ["q"] : []),
//   ]).size;

//   useEffect(() => {
//     if (!open) return;
//     const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
//     document.addEventListener("keydown", onKey);
//     return () => document.removeEventListener("keydown", onKey);
//   }, [open]);

//   return (
//     <>
//       <button
//         type="button"
//         onClick={() => setOpen(true)}
//         className="ml-auto flex h-9 shrink-0 items-center gap-1.5 border border-line bg-white px-3.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-olive transition-colors hover:border-maroon hover:text-maroon lg:hidden"
//       >
//         <Filter className="h-4 w-4" aria-hidden="true" /> Filters
//         {activeCount > 0 && (
//           <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-maroon px-1 text-[10px] font-semibold leading-none text-white">
//             {activeCount}
//           </span>
//         )}
//       </button>

//       {/* Portalled to <body> so no page wrapper (e.g. the route fade) can trap it beneath the sticky header. */}
//       {mounted &&
//         createPortal(
//           <div
//             className={cn(
//               "fixed inset-0 z-[70] lg:hidden",
//               open ? "pointer-events-auto" : "pointer-events-none",
//             )}
//             aria-hidden={!open}
//           >
//             <div
//               onClick={() => setOpen(false)}
//               className={cn(
//                 "absolute inset-0 bg-ink/40 transition-opacity",
//                 open ? "opacity-100" : "opacity-0",
//               )}
//             />
//             <aside
//               role="dialog"
//               aria-modal="true"
//               aria-label="Filters"
//               className={cn(
//                 "absolute inset-y-0 right-0 flex w-[88%] max-w-sm flex-col bg-white shadow-2xl transition-transform duration-300",
//                 open ? "translate-x-0" : "translate-x-full",
//               )}
//               style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
//             >
//               <div className="flex items-center justify-between border-b border-line px-5 py-4">
//                 <span className={headingClass}>Filters</span>
//                 <button
//                   type="button"
//                   onClick={() => setOpen(false)}
//                   aria-label="Close filters"
//                   className="rounded-full p-1.5 text-olive hover:bg-maroon/10"
//                 >
//                   <X className="h-5 w-5" />
//                 </button>
//               </div>
//               <div className="flex-1 overflow-y-auto px-5 pb-4 pt-1">
//                 <FilterBody
//                   choices={choices}
//                   total={facets.total}
//                   onApply={() => setOpen(false)}
//                 />
//               </div>
//               <div className="flex gap-3 border-t border-line px-5 py-4">
//                 <button
//                   type="button"
//                   onClick={clearAll}
//                   disabled={!activeCount}
//                   className="h-11 flex-1 border border-line text-[12px] font-semibold uppercase tracking-[0.08em] text-olive transition-colors hover:border-maroon hover:text-maroon disabled:opacity-40"
//                 >
//                   Clear all
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setOpen(false)}
//                   className="h-11 flex-1 bg-maroon text-[12px] font-semibold uppercase tracking-[0.08em] text-white transition-colors hover:bg-gold"
//                 >
//                   Show results
//                 </button>
//               </div>
//             </aside>
//           </div>,
//           document.body,
//         )}
//     </>
//   );
// }

// /** One selectable filter value with an optional live product count. */
// function OptionRow({
//   label,
//   count,
//   active,
//   onClick,
// }: {
//   label: string;
//   count?: number;
//   active: boolean;
//   onClick: () => void;
// }) {
//   return (
//     <button
//       type="button"
//       onClick={onClick}
//       aria-pressed={active}
//       className={cn(
//         "flex w-full items-center gap-2 rounded-md px-1.5 py-[7px] text-left text-[13.5px] leading-5 transition-colors",
//         active
//           ? "bg-maroon/[0.07] font-medium text-maroon"
//           : "font-normal text-ink/75 hover:bg-maroon/[0.04] hover:text-maroon",
//       )}
//     >
//       <span className="min-w-0 flex-1 truncate">{label}</span>
//       {active && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
//       {count != null && (
//         <span
//           className={cn(
//             "shrink-0 text-right text-[12px] leading-5 tabular-nums",
//             active ? "text-maroon/80" : "text-muted",
//           )}
//         >
//           {count}
//         </span>
//       )}
//     </button>
//   );
// }

// /** Collapsible filter section with the shared heading + chevron alignment. */
// function FilterGroup({
//   title,
//   children,
//   defaultOpen = false,
// }: {
//   title: string;
//   children: React.ReactNode;
//   defaultOpen?: boolean;
// }) {
//   const [open, setOpen] = useState(defaultOpen);

//   return (
//     <div className="border-b border-line py-4 last:border-b-0">
//       <button
//         type="button"
//         onClick={() => setOpen((value) => !value)}
//         aria-expanded={open}
//         className="flex w-full items-center justify-between gap-3 text-left"
//       >
//         <span className={headingClass}>{title}</span>
//         <ChevronDown
//           className={cn(
//             "h-4 w-4 shrink-0 text-muted transition-transform duration-200",
//             open && "rotate-180",
//           )}
//           aria-hidden="true"
//         />
//       </button>
//       {open && <div className="mt-2.5">{children}</div>}
//     </div>
//   );
// }

"use client";

import {
  ChevronDown,
  Filter,
  LayoutGrid,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import type { BarcodeFacets, FacetOption } from "@/domain/types";
import { formatCategoryDisplayName } from "@/lib/add-on-categories";
import { NavigationLoadingOverlay } from "@/components/ui/navigation-loading-overlay";
import { cn } from "@/lib/utils";

type Props = {
  facets: BarcodeFacets;
};

const PRICE_KEYS = ["priceMin", "priceMax"] as const;

/** Shortcuts for the price input below; any custom range can still be typed. */
const PRICE_RANGES = [
  { label: "Under ₹1,000", min: "", max: "1000" },
  { label: "₹1,000 – ₹2,500", min: "1000", max: "2500" },
  { label: "₹2,500 – ₹5,000", min: "2500", max: "5000" },
  { label: "₹5,000 – ₹10,000", min: "5000", max: "10000" },
  { label: "Above ₹10,000", min: "10000", max: "" },
];

/** Section headings share one type scale on the sidebar and in the mobile drawer. */
const headingClass =
  "font-heading text-[13px] font-bold uppercase leading-5 tracking-[0.12em] text-ink";

/** Shared "filters are loading" flag, so one overlay serves the sidebar and the mobile drawer. */
let filterLoading = false;
const filterLoadingListeners = new Set<() => void>();
function setFilterLoading(value: boolean) {
  if (filterLoading === value) return;
  filterLoading = value;
  filterLoadingListeners.forEach((listener) => listener());
}
function useFilterLoading() {
  return useSyncExternalStore(
    (listener) => {
      filterLoadingListeners.add(listener);
      return () => {
        filterLoadingListeners.delete(listener);
      };
    },
    () => filterLoading,
    () => false,
  );
}

/** Pink loader shown from the moment a filter is applied until the new results arrive. */
function FilterLoadingOverlay() {
  const loading = useFilterLoading();
  const key = useSearchParams().toString();
  useEffect(() => setFilterLoading(false), [key]);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setFilterLoading(false), 12_000);
    return () => clearTimeout(timer);
  }, [loading]);
  return <NavigationLoadingOverlay label={loading ? "Products" : null} />;
}

function useFilterUrl() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const push = (next: URLSearchParams) => {
    const href = `${pathname}${next.size ? `?${next.toString()}` : ""}`;
    const current = `${pathname}${sp.toString() ? `?${sp.toString()}` : ""}`;
    if (href !== current) setFilterLoading(true);
    router.push(href, { scroll: false });
  };

  /** Set or clear several URL keys in one navigation (used by the price filter). */
  const updateMany = (values: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    // Older links may still carry the removed category parameters.
    if (values.group !== undefined) {
      next.delete("subgroup");
      next.delete("category");
    }
    next.delete("page");
    push(next);
  };

  const update = (key: string, value: string) => updateMany({ [key]: value });

  const clearAll = () => {
    const next = new URLSearchParams();
    for (const keep of ["sort", "view"]) {
      const value = sp.get(keep);
      if (value) next.set(keep, value);
    }
    push(next);
  };

  return { sp, update, updateMany, clearAll };
}

type Choice = {
  key: string;
  label: string;
  options: FacetOption[];
  selectionMode?: "single" | "multiple";
};

function facetChoices(facets: BarcodeFacets): Choice[] {
  const choices: Choice[] = [];
  const categories = [...(facets.subgroup ?? [])]
    .sort((a, b) => b.count - a.count)
    .map((option) => ({
      ...option,
      label: formatCategoryDisplayName(option.label),
    }));
  if (categories.length) {
    choices.push({
      key: "subgroup",
      label: "Category",
      options: categories,
      selectionMode: "single",
    });
  }

  const seenKeys = new Set<string>();
  const builtInMap: Record<string, FacetOption[] | undefined> = {
    weave: facets.weave,
    fabric: facets.fabric,
    craft: facets.craft,
    occasion: facets.occasion,
    color: facets.color,
  };

  for (const cf of facets.configuredFilters ?? []) {
    const paramKey = cf.paramKey || cf.key;
    const options = Object.hasOwn(builtInMap, cf.key)
      ? (builtInMap[cf.key] ?? [])
      : (facets.dynamic?.[paramKey] ?? []);
    if (!options.length || seenKeys.has(paramKey)) continue;
    seenKeys.add(paramKey);
    choices.push({
      key: paramKey,
      label: cf.label,
      options,
      selectionMode: cf.selectionMode ?? "multiple",
    });
  }

  const fallbackOrder: Array<[string, string, FacetOption[] | undefined]> = [
    ["fabric", "By Fabrics", facets.fabric],
    ["weave", "By Weave", facets.weave],
    ["craft", "By Craft", facets.craft],
    ["occasion", "By Occasion", facets.occasion],
    ["color", "By Colour", facets.color],
  ];
  if (!facets.configuredFilters?.length) {
    for (const [key, label, opts] of fallbackOrder) {
      if (opts?.length && !seenKeys.has(key)) {
        seenKeys.add(key);
        choices.push({ key, label, options: opts, selectionMode: "multiple" });
      }
    }
  }

  return choices;
}

/** Whole rupees only; anything else is treated as empty. */
const cleanPrice = (value: FormDataEntryValue | null) => {
  const raw = String(value ?? "").trim();
  const n = Number(raw);
  return raw !== "" && Number.isFinite(n) && n >= 0
    ? String(Math.floor(n))
    : "";
};

const priceInputClass =
  "h-10 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-[13px] leading-5 text-ink placeholder:text-muted focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15";

function PriceFilter({ onApply }: { onApply?: () => void }) {
  const { sp, updateMany } = useFilterUrl();
  const min = sp.get("priceMin") ?? "";
  const max = sp.get("priceMax") ?? "";
  const hasPrice = Boolean(min || max);

  const apply = (nextMin: string, nextMax: string) => {
    updateMany({ priceMin: nextMin, priceMax: nextMax });
    onApply?.();
  };

  return (
    <FilterGroup title="Price" icon={Tag} defaultOpen>
      <div className="flex flex-wrap gap-2">
        <Chip
          label="All prices"
          active={!hasPrice}
          onClick={() => apply("", "")}
        />
        {PRICE_RANGES.map((range) => (
          <Chip
            key={range.label}
            label={range.label}
            active={Boolean(hasPrice) && min === range.min && max === range.max}
            onClick={() => apply(range.min, range.max)}
          />
        ))}
      </div>

      {/* key resets the typed values whenever the URL changes (quick range, clear all) */}
      <form
        key={`${min}-${max}`}
        className="mt-4 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          let lo = cleanPrice(data.get("min"));
          let hi = cleanPrice(data.get("max"));
          if (lo && hi && Number(lo) > Number(hi)) [lo, hi] = [hi, lo];
          apply(lo, hi);
        }}
      >
        <input
          name="min"
          type="number"
          min={0}
          inputMode="numeric"
          defaultValue={min}
          placeholder="Min ₹"
          aria-label="Minimum price"
          className={priceInputClass}
        />
        <span className="text-[13px] text-muted" aria-hidden="true">
          –
        </span>
        <input
          name="max"
          type="number"
          min={0}
          inputMode="numeric"
          defaultValue={max}
          placeholder="Max ₹"
          aria-label="Maximum price"
          className={priceInputClass}
        />
        <button
          type="submit"
          className="h-10 shrink-0 rounded-xl bg-gradient-to-b from-[#e8368a] to-maroon px-4 text-[12px] font-bold uppercase tracking-wide text-white shadow-[0_8px_18px_-8px_rgba(219,26,114,0.8)] transition-all hover:brightness-110 active:scale-95"
        >
          Go
        </button>
      </form>
    </FilterGroup>
  );
}

/** Category + Price only; shared by the desktop sidebar and the mobile drawer. */
function FilterBody({
  choices,
  total,
  onApply,
}: {
  choices: Choice[];
  total: number;
  onApply?: () => void;
}) {
  const { sp, update } = useFilterUrl();

  return (
    <>
      <form
        key={sp.get("q") ?? ""}
        className="relative mb-2 mt-3"
        onSubmit={(event) => {
          event.preventDefault();
          update(
            "q",
            String(new FormData(event.currentTarget).get("q") ?? "").trim(),
          );
          onApply?.();
        }}
      >
        <input
          name="q"
          defaultValue={sp.get("q") ?? ""}
          placeholder="Search in this collection"
          aria-label="Search products"
          className="h-11 w-full rounded-xl border border-line bg-white pl-4 pr-12 text-[13.5px] leading-5 text-ink placeholder:text-ink/45 focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
        />
        <button
          type="submit"
          aria-label="Search"
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg bg-gradient-to-b from-[#e8368a] to-maroon text-white shadow-[0_6px_14px_-6px_rgba(219,26,114,0.8)] transition-all hover:brightness-110 active:scale-95"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      {choices.map(({ key, label, options, selectionMode }) => {
        const selectedValues = sp
          .getAll(key)
          .flatMap((v) => v.split(","))
          .map((v) => v.trim())
          .filter(Boolean);
        const selectedSet = new Set(selectedValues.map((v) => v.toLowerCase()));
        const isMulti = selectionMode === "multiple";
        const allLabel =
          label === "Category"
            ? "All categories"
            : label.toLowerCase().startsWith("by ")
              ? `All ${label.slice(3).toLowerCase()}`
              : `All ${label.toLowerCase()}`;
        const toggleOption = (optionValue: string) => {
          if (!isMulti) {
            update(
              key,
              selectedSet.has(optionValue.toLowerCase()) ? "" : optionValue,
            );
            return;
          }
          const lower = optionValue.toLowerCase();
          const next = selectedSet.has(lower)
            ? selectedValues.filter((v) => v.toLowerCase() !== lower)
            : [...selectedValues, optionValue];
          update(key, next.join(","));
        };
        return (
          <FilterGroup
            key={key}
            title={label}
            icon={key === "subgroup" ? LayoutGrid : SlidersHorizontal}
            defaultOpen
          >
            <ul className="space-y-0.5">
              <li>
                <OptionRow
                  label={allLabel}
                  count={total}
                  active={selectedValues.length === 0}
                  onClick={() => update(key, "")}
                />
              </li>
              {options.map((option) => (
                <li key={option.value}>
                  <OptionRow
                    label={option.label}
                    count={option.count}
                    active={selectedSet.has(option.value.toLowerCase())}
                    onClick={() => toggleOption(option.value)}
                  />
                </li>
              ))}
            </ul>
          </FilterGroup>
        );
      })}

      <PriceFilter onApply={onApply} />
    </>
  );
}

/** Desktop (lg+) filter column beside the product grid; small screens use the drawer instead. */
export function BarcodeFilterSidebar({ facets }: Props) {
  const { sp, clearAll } = useFilterUrl();
  const choices = facetChoices(facets);
  const dynamicUrlKeys = Array.from(sp.keys()).filter((k) =>
    k.startsWith("filter_"),
  );
  const activeCount = new Set([
    ...PRICE_KEYS.filter((key) => sp.get(key)),
    ...choices.map((choice) => choice.key).filter((key) => sp.get(key)),
    ...dynamicUrlKeys.filter((key) => sp.get(key)),
    ...(sp.get("q") ? ["q"] : []),
  ]).size;

  return (
    <aside aria-label="Product filters" className="hidden lg:block">
      <FilterLoadingOverlay />
      <div className="sticky top-4 overflow-hidden rounded-2xl border border-maroon/10 bg-white shadow-[0_20px_44px_-30px_rgba(122,18,56,0.55)]">
        <div className="flex items-center justify-between gap-2 border-b border-maroon/10 bg-gradient-to-r from-[#fff1f7] to-white px-3 py-3.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-maroon/20 bg-white text-maroon shadow-[0_6px_14px_-8px_rgba(219,26,114,0.6)]">
              <Filter className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className={cn(headingClass, "truncate")}>Filters</span>
            {activeCount > 0 && (
              <span className="flex h-5 shrink-0 min-w-5 items-center justify-center rounded-full bg-maroon/15 px-1.5 text-[11px] font-bold leading-none text-maroon">
                {activeCount}
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={clearAll}
            disabled={!activeCount}
            className="shrink-0 whitespace-nowrap rounded-xl border border-maroon/25 bg-white px-2.5 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.04em] text-maroon shadow-sm transition-colors hover:bg-maroon hover:text-white disabled:cursor-default disabled:border-line disabled:text-muted disabled:opacity-60 disabled:hover:bg-transparent disabled:hover:text-muted"
          >
            Clear all
          </button>
        </div>
        <div className="we-scroller max-h-[calc(100vh-6.5rem)] overflow-y-auto px-4 pb-3 pt-1">
          <FilterBody choices={choices} total={facets.total} />
        </div>
      </div>
    </aside>
  );
}

/**
 * Small-screen entry point: a Filters button that opens the same Category and
 * Price sections in a drawer. Nothing renders beside it on desktop.
 */
export function BarcodeCollectionFilters({ facets }: Props) {
  const { sp, clearAll } = useFilterUrl();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const choices = facetChoices(facets);
  const dynamicUrlKeys = Array.from(sp.keys()).filter((k) =>
    k.startsWith("filter_"),
  );
  const activeCount = new Set([
    ...PRICE_KEYS.filter((key) => sp.get(key)),
    ...choices.map((choice) => choice.key).filter((key) => sp.get(key)),
    ...dynamicUrlKeys.filter((key) => sp.get(key)),
    ...(sp.get("q") ? ["q"] : []),
  ]).size;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) =>
      event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ml-auto flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-maroon/20 bg-white px-4 text-[12px] font-bold uppercase tracking-[0.08em] text-maroon shadow-[0_8px_18px_-12px_rgba(122,18,56,0.6)] transition-colors hover:bg-maroon hover:text-white lg:hidden"
      >
        <Filter className="h-4 w-4" aria-hidden="true" /> Filters
        {activeCount > 0 && (
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-maroon px-1 text-[10px] font-semibold leading-none text-white">
            {activeCount}
          </span>
        )}
      </button>

      {/* Portalled to <body> so no page wrapper (e.g. the route fade) can trap it beneath the sticky header. */}
      {mounted &&
        createPortal(
          <div
            className={cn(
              "fixed inset-0 z-[70] lg:hidden",
              open ? "pointer-events-auto" : "pointer-events-none",
            )}
            aria-hidden={!open}
          >
            <div
              onClick={() => setOpen(false)}
              className={cn(
                "absolute inset-0 bg-ink/40 transition-opacity",
                open ? "opacity-100" : "opacity-0",
              )}
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Filters"
              className={cn(
                "absolute inset-y-0 right-0 flex w-[88%] max-w-sm flex-col rounded-l-3xl bg-white shadow-2xl transition-transform duration-300",
                open ? "translate-x-0" : "translate-x-full",
              )}
              style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
            >
              <div className="flex items-center justify-between rounded-tl-3xl border-b border-maroon/10 bg-gradient-to-r from-[#fff1f7] to-white px-5 py-4">
                <span className={headingClass}>Filters</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close filters"
                  className="rounded-full p-1.5 text-olive hover:bg-maroon/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-5 pb-4 pt-1">
                <FilterBody
                  choices={choices}
                  total={facets.total}
                  onApply={() => setOpen(false)}
                />
              </div>
              <div className="flex gap-3 border-t border-line px-5 py-4">
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={!activeCount}
                  className="h-11 flex-1 rounded-full border border-maroon/25 text-[12px] font-bold uppercase tracking-[0.08em] text-maroon transition-colors hover:bg-maroon/5 disabled:opacity-40"
                >
                  Clear all
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="h-11 flex-1 rounded-full bg-gradient-to-b from-[#e8368a] to-maroon text-[12px] font-bold uppercase tracking-[0.08em] text-white shadow-[0_10px_20px_-10px_rgba(219,26,114,0.85)] transition-all hover:brightness-110"
                >
                  Show results
                </button>
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}

/** One selectable filter value with an optional live product count. */
function OptionRow({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[14px] leading-5 transition-all",
        active
          ? "bg-gradient-to-r from-[#ffe3ef] to-[#fff1f7] font-semibold text-maroon"
          : "font-normal text-ink/80 hover:bg-[#fff4f9] hover:text-maroon",
      )}
    >
      {/* round radio marker for every filter (a filled dot when selected) */}
      <span
        aria-hidden="true"
        className={cn(
          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
          active
            ? "border-maroon bg-white"
            : "border-ink/25 bg-white group-hover:border-maroon/60",
        )}
      >
        {active && <span className="h-2.5 w-2.5 rounded-full bg-maroon" />}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count != null && (
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-right text-[11.5px] font-medium leading-4 tabular-nums",
            active
              ? "border border-maroon/30 bg-white text-maroon"
              : "bg-ink/[0.05] text-ink/55",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}

/** Rounded quick-pick pill (price ranges). */
function Chip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3.5 py-1.5 text-[13px] leading-5 transition-all active:scale-95",
        active
          ? "border-maroon bg-maroon font-semibold text-white shadow-[0_8px_16px_-8px_rgba(219,26,114,0.8)]"
          : "border-line bg-white text-ink/80 shadow-sm hover:border-maroon/50 hover:bg-[#fff4f9] hover:text-maroon",
      )}
    >
      {label}
    </button>
  );
}

/** Collapsible filter section with the shared heading + chevron alignment. */
function FilterGroup({
  title,
  icon: Icon,
  children,
  defaultOpen = false,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-maroon/10 py-4 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="flex items-center gap-2.5">
          {Icon && (
            <Icon
              className="h-[18px] w-[18px] text-maroon"
              aria-hidden="true"
            />
          )}
          <span className={headingClass}>{title}</span>
        </span>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-maroon/30 bg-white text-maroon">
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform duration-200",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </span>
      </button>
      {open && <div className="mt-3">{children}</div>}
    </div>
  );
}
