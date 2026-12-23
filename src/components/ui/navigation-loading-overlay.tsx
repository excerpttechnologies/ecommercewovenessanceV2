// "use client";

// import { createPortal } from "react-dom";

// /** Full-screen centered navigation spinner shown while a slow route transition is in progress. */
// export function NavigationLoadingOverlay({ label }: { label: string | null }) {
//   if (!label || typeof document === "undefined") return null;

//   return createPortal(
//     <div
//       role="status"
//       aria-live="polite"
//       className="fixed inset-0 z-[95] flex items-center justify-center bg-ivory/75 px-4 backdrop-blur-[2px]"
//     >
//       <div className="flex flex-col items-center gap-3 rounded-2xl border border-maroon/15 bg-white px-8 py-6 text-center shadow-[0_20px_50px_-15px_rgba(122,18,56,0.35)]">
//         <span
//           aria-hidden="true"
//           className="h-11 w-11 animate-spin rounded-full border-4 border-line border-t-maroon"
//         />
//         <p className="text-sm font-semibold text-olive">
//           Loading {label}…
//         </p>
//       </div>
//     </div>,
//     document.body,
//   );
// }

"use client";

import { ShoppingBag } from "lucide-react";
import { createPortal } from "react-dom";

/** Full-screen centered loader shown while a slow route transition or filter change is in progress. */
export function NavigationLoadingOverlay({ label }: { label: string | null }) {
  if (!label || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[95] flex items-center justify-center bg-white/55 px-4 backdrop-blur-md"
    >
      <div className="relative w-[300px] max-w-full overflow-hidden rounded-3xl border border-white/80 bg-gradient-to-b from-white to-[#fff0f6] px-8 pb-20 pt-8 text-center shadow-[0_30px_70px_-20px_rgba(219,26,114,0.45)]">
        <div
          className="relative mx-auto flex h-20 w-20 items-center justify-center"
          aria-hidden="true"
        >
          <span className="absolute inset-0 rounded-full border-[3px] border-maroon/15" />
          <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-r-maroon/60 border-t-maroon" />
          <ShoppingBag className="h-7 w-7 text-maroon" strokeWidth={1.8} />
        </div>
        <p className="mt-5 text-lg font-bold leading-tight text-ink">
          Loading {label}…
        </p>
        <p className="mt-1 text-[13px] text-ink/60">Please wait a moment</p>
        <div
          className="relative z-10 mt-4 flex justify-center gap-1.5"
          aria-hidden="true"
        >
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-1.5 w-1.5 animate-pulse rounded-full bg-maroon"
              style={{ animationDelay: `${i * 200}ms` }}
            />
          ))}
        </div>
        {/* soft pink wave along the bottom edge */}
        <svg
          aria-hidden="true"
          viewBox="0 0 300 64"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full"
        >
          <path
            d="M0 28C50 8 90 8 150 28S250 48 300 24V64H0Z"
            fill="#f9a8cd"
            fillOpacity="0.45"
          />
          <path
            d="M0 42C60 24 110 30 160 44S255 58 300 38V64H0Z"
            fill="#f472b6"
            fillOpacity="0.55"
          />
        </svg>
      </div>
    </div>,
    document.body,
  );
}
