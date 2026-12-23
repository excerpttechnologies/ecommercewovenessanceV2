"use client";

import { ArrowRight, Check, ChevronDown, Droplet, Filter, Grid3x3, LayoutGrid, Palette, RotateCcw, Scissors, Search, SlidersHorizontal, Sparkles, Tag, Waves, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import type { BarcodeFacets, FacetOption } from "@/domain/types";
import { formatCategoryDisplayName } from "@/lib/add-on-categories";
import { LeafSpray } from "@/components/ui/ornaments";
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
const headingClass = "font-display text-[16px] font-semibold leading-5 text-olive";

/** Icon per filter, matched on its label because the filters are set up in RetailERP. First match wins. */
const FILTER_ICONS: [RegExp, LucideIcon, boolean?][] = [
  [/categor/i, LayoutGrid, true],
  [/design|pattern|motif|print/i, Palette],
  [/fabric|material/i, Grid3x3],
  [/weave/i, Waves],
  [/craft|work/i, Scissors],
  [/occasion/i, Sparkles],
  [/colou?r/i, Droplet, true],
  [/price/i, Tag, true],
];

/** RetailERP filter names come in mixed case ("BY DESIGN", "by fabrics"); show them all as "By Design". */
const titleCase = (label: string) =>
  label.trim().toLowerCase().replace(/(^|[\s/&-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());

function FilterIcon({ label }: { label: string }) {
  const [, Icon, solid] = FILTER_ICONS.find(([pattern]) => pattern.test(label)) ?? [null, SlidersHorizontal, false];
  return <Icon className={cn("h-[18px] w-[18px] shrink-0 text-gold", solid && "fill-current")} aria-hidden="true" />;
}

/** Round pink badge with a filter icon, beside the "Filters" heading. */
function FiltersTitle({ activeCount }: { activeCount: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-maroon/10 text-gold">
        <Filter className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <span className="font-display text-[21px] font-semibold leading-6 text-olive">Filters</span>
      {activeCount > 0 && (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-maroon px-1.5 text-[11px] font-semibold leading-none text-white">
          {activeCount}
        </span>
      )}
    </span>
  );
}

/** Small banner under the filters. On the Fabrics page itself it leads on to Plain Fabrics. */
function FabricBanner() {
  const pathname = usePathname();
  const href = pathname === "/collections/fabrics" ? "/collections/plain-fabrics" : "/collections/fabrics";
  return (
    <Link
      href={href}
      className="group relative flex items-center gap-2 overflow-hidden rounded-xl bg-maroon/[0.08] py-3 pl-14 pr-3 transition-colors hover:bg-maroon/[0.13]"
    >
      <LeafSpray className="absolute -left-2 -top-1 h-20 w-[72px] text-gold/50" />
      <span className="min-w-0 flex-1 font-display text-[13px] italic leading-[1.35] text-olive">
        Find the perfect fabric for your next creation
      </span>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold text-white transition-transform group-hover:translate-x-0.5">
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </span>
    </Link>
  );
}

function useFilterUrl() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const push = (next: URLSearchParams) =>
    router.push(`${pathname}${next.size ? `?${next.toString()}` : ""}`, { scroll: false });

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
    .map((option) => ({ ...option, label: formatCategoryDisplayName(option.label) }));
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
      ? builtInMap[cf.key] ?? []
      : facets.dynamic?.[paramKey] ?? [];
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
  if (!(facets.configuredFilters?.length)) {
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
  return raw !== "" && Number.isFinite(n) && n >= 0 ? String(Math.floor(n)) : "";
};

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
    <FilterGroup title="Price" activeCount={hasPrice ? 1 : 0}>
      <ul className="space-y-0.5">
        <li>
          <OptionRow label="All prices" active={!hasPrice} onClick={() => apply("", "")} />
        </li>
        {PRICE_RANGES.map((range) => (
          <li key={range.label}>
            <OptionRow
              label={range.label}
              active={Boolean(hasPrice) && min === range.min && max === range.max}
              onClick={() => apply(range.min, range.max)}
            />
          </li>
        ))}
      </ul>

      {/* key resets the typed values whenever the URL changes (quick range, clear all) */}
      <form
        key={`${min}-${max}`}
        className="mt-3 flex items-center gap-2"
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
          className="h-9 w-full min-w-0 rounded-md border border-line bg-white px-2.5 text-[13px] leading-5 text-ink placeholder:text-muted focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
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
          className="h-9 w-full min-w-0 rounded-md border border-line bg-white px-2.5 text-[13px] leading-5 text-ink placeholder:text-muted focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
        />
        <button
          type="submit"
          className="h-9 shrink-0 rounded-md bg-maroon px-3 text-[12px] font-semibold uppercase tracking-wide text-white transition-colors hover:bg-gold"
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
    <div className="space-y-2.5">
      <form
        key={sp.get("q") ?? ""}
        className="relative"
        onSubmit={(event) => {
          event.preventDefault();
          update("q", String(new FormData(event.currentTarget).get("q") ?? "").trim());
          onApply?.();
        }}
      >
        <input
          name="q"
          defaultValue={sp.get("q") ?? ""}
          placeholder="Search in this collection…"
          aria-label="Search products"
          className="h-11 w-full rounded-xl border border-line bg-[#faf7f8] pl-11 pr-3 text-[13px] leading-5 text-ink placeholder:text-muted focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
        />
        <button
          type="submit"
          aria-label="Search"
          className="absolute left-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-olive/70 transition-colors hover:bg-maroon/5 hover:text-maroon"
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
        const allLabel = label === "Category"
          ? "All categories"
          : label.toLowerCase().startsWith("by ")
            ? `All ${label.slice(3).toLowerCase()}`
            : `All ${label.toLowerCase()}`;
        const toggleOption = (optionValue: string) => {
          if (!isMulti) {
            update(key, selectedSet.has(optionValue.toLowerCase()) ? "" : optionValue);
            return;
          }
          const lower = optionValue.toLowerCase();
          const next = selectedSet.has(lower)
            ? selectedValues.filter((v) => v.toLowerCase() !== lower)
            : [...selectedValues, optionValue];
          update(key, next.join(","));
        };
        return (
          <FilterGroup key={key} title={label} activeCount={selectedValues.length}>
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
      <FabricBanner />
    </div>
  );
}

/** Desktop (lg+) filter column beside the product grid; small screens use the drawer instead. */
export function BarcodeFilterSidebar({ facets }: Props) {
  const { sp, clearAll } = useFilterUrl();
  const choices = facetChoices(facets);
  const dynamicUrlKeys = Array.from(sp.keys()).filter((k) => k.startsWith("filter_"));
  const activeCount = new Set([
    ...PRICE_KEYS.filter((key) => sp.get(key)),
    ...choices.map((choice) => choice.key).filter((key) => sp.get(key)),
    ...dynamicUrlKeys.filter((key) => sp.get(key)),
    ...(sp.get("q") ? ["q"] : []),
  ]).size;

  return (
    <aside aria-label="Product filters" className="hidden lg:block">
      <div className="sticky top-4 overflow-hidden rounded-2xl border border-maroon/10 bg-white shadow-[0_16px_40px_-24px_rgba(122,18,56,0.4)]">
        <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-3">
          <FiltersTitle activeCount={activeCount} />
          <button
            type="button"
            onClick={clearAll}
            disabled={!activeCount}
            className="flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-maroon transition-colors hover:text-gold disabled:cursor-default disabled:text-olive/55"
          >
            Clear All <RotateCcw className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
        <div className="we-scroller max-h-[calc(100vh-4.5rem)] overflow-y-auto p-3.5">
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
  const dynamicUrlKeys = Array.from(sp.keys()).filter((k) => k.startsWith("filter_"));
  const activeCount = new Set([
    ...PRICE_KEYS.filter((key) => sp.get(key)),
    ...choices.map((choice) => choice.key).filter((key) => sp.get(key)),
    ...dynamicUrlKeys.filter((key) => sp.get(key)),
    ...(sp.get("q") ? ["q"] : []),
  ]).size;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ml-auto flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-white px-3.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-olive transition-colors hover:border-maroon hover:text-maroon lg:hidden"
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
                "absolute inset-y-0 right-0 flex w-[88%] max-w-sm flex-col bg-white shadow-2xl transition-transform duration-300",
                open ? "translate-x-0" : "translate-x-full",
              )}
              style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
            >
              <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                <FiltersTitle activeCount={activeCount} />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close filters"
                  className="rounded-full p-1.5 text-olive hover:bg-maroon/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-4">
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
                  className="h-11 flex-1 rounded-xl border border-line text-[12px] font-semibold uppercase tracking-[0.08em] text-olive transition-colors hover:border-maroon hover:text-maroon disabled:opacity-40"
                >
                  Clear all
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="h-11 flex-1 rounded-xl bg-maroon text-[12px] font-semibold uppercase tracking-[0.08em] text-white transition-colors hover:bg-gold"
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
        "flex w-full items-center gap-2 rounded-md px-1.5 py-[7px] text-left text-[13.5px] leading-5 transition-colors",
        active
          ? "bg-maroon/[0.07] font-medium text-maroon"
          : "font-normal text-ink/75 hover:bg-maroon/[0.04] hover:text-maroon",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {active && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
      {count != null && (
        <span
          className={cn(
            "shrink-0 text-right text-[12px] leading-5 tabular-nums",
            active ? "text-maroon/80" : "text-muted",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}

/**
 * Collapsible filter row: icon, name and arrow. Starts closed so all the filters fit on screen,
 * or open when the page loads with something already picked in it.
 */
function FilterGroup({
  title,
  children,
  activeCount = 0,
}: {
  title: string;
  children: React.ReactNode;
  activeCount?: number;
}) {
  const [open, setOpen] = useState(activeCount > 0);

  return (
    <div className="rounded-xl border border-line bg-white shadow-[0_4px_12px_-10px_rgba(122,18,56,0.45)]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left transition-colors hover:bg-maroon/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/30"
      >
        <FilterIcon label={title} />
        <span className={cn(headingClass, "min-w-0 flex-1 truncate")}>{titleCase(title)}</span>
        {activeCount > 0 && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-maroon px-1 text-[10px] font-semibold leading-none text-white">
            {activeCount}
          </span>
        )}
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-olive transition-transform duration-200", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && <div className="border-t border-line px-2.5 pb-3 pt-2">{children}</div>}
    </div>
  );
}
