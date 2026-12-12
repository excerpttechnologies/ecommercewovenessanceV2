"use client";

import { createPortal } from "react-dom";

/** Full-screen centered navigation spinner shown while a slow route transition is in progress. */
export function NavigationLoadingOverlay({ label }: { label: string | null }) {
  if (!label || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[95] flex items-center justify-center bg-ivory/75 px-4 backdrop-blur-[2px]"
    >
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-maroon/15 bg-white px-8 py-6 text-center shadow-[0_20px_50px_-15px_rgba(122,18,56,0.35)]">
        <span
          aria-hidden="true"
          className="h-11 w-11 animate-spin rounded-full border-4 border-line border-t-maroon"
        />
        <p className="text-sm font-semibold text-olive">
          Loading {label}…
        </p>
      </div>
    </div>,
    document.body,
  );
}
