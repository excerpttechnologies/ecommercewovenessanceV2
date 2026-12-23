// import type { ShippingReturnsInfo } from "@/lib/product-info";

// const SECTIONS: { key: keyof ShippingReturnsInfo; title: string }[] = [
//   { key: "processing", title: "Order processing" },
//   { key: "availability", title: "Shipping availability" },
//   { key: "delivery", title: "Estimated delivery" },
//   { key: "international", title: "International shipping" },
//   { key: "charges", title: "Shipping charges" },
//   { key: "returnEligibility", title: "Return eligibility" },
//   { key: "exchange", title: "Exchange conditions" },
//   { key: "refunds", title: "Refund process" },
//   { key: "damaged", title: "Damaged or incorrect product" },
//   { key: "howToRequest", title: "How to request a return" },
// ];

// export function ShippingReturnsTab({ info }: { info: ShippingReturnsInfo }) {
//   return (
//     <div className="sm:columns-2 sm:gap-x-8 space-y-0">
//       {SECTIONS.map(({ key, title }) => (
//         <div key={key} className="mb-3 break-inside-avoid">
//           <h3 className="text-[11px] font-semibold uppercase tracking-wider text-olive">{title}</h3>
//           <p className="m-0 mt-0.5 text-sm leading-snug text-ink/80">{info[key]}</p>
//         </div>
//       ))}
//     </div>
//   );
// }

import {
  ClipboardList,
  Globe,
  IndianRupee,
  Info,
  MapPin,
  Package,
  Repeat,
  TriangleAlert,
  Truck,
  Undo2,
} from "lucide-react";
import type { ShippingReturnsInfo } from "@/lib/product-info";

const SECTION_ICONS: Record<
  keyof ShippingReturnsInfo,
  React.ComponentType<{ className?: string }>
> = {
  processing: Info,
  availability: MapPin,
  delivery: Truck,
  international: Globe,
  charges: IndianRupee,
  returnEligibility: Package,
  exchange: Repeat,
  refunds: Undo2,
  damaged: TriangleAlert,
  howToRequest: ClipboardList,
};

const SECTIONS: { key: keyof ShippingReturnsInfo; title: string }[] = [
  { key: "processing", title: "Order processing" },
  { key: "availability", title: "Shipping availability" },
  { key: "delivery", title: "Estimated delivery" },
  { key: "international", title: "International shipping" },
  { key: "charges", title: "Shipping charges" },
  { key: "returnEligibility", title: "Return eligibility" },
  { key: "exchange", title: "Exchange conditions" },
  { key: "refunds", title: "Refund process" },
  { key: "damaged", title: "Damaged or incorrect product" },
  { key: "howToRequest", title: "How to request a return" },
];

export function ShippingReturnsTab({ info }: { info: ShippingReturnsInfo }) {
  return (
    <div className="space-y-0 sm:columns-2 sm:gap-x-8">
      {SECTIONS.map(({ key, title }) => {
        const Icon = SECTION_ICONS[key];
        return (
          <div key={key} className="mb-4 break-inside-avoid">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-ink">
              <Icon className="h-4 w-4 shrink-0 text-maroon" /> {title}
            </h3>
            <p className="m-0 mt-1 text-[13px] leading-snug text-ink/80 sm:pl-6">
              {info[key]}
            </p>
          </div>
        );
      })}
    </div>
  );
}
