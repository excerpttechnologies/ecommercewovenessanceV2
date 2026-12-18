"use client";

import { useEffect } from "react";

/** Opens the browser print dialog once the combined document has rendered. */
export function AutoPrint() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 500);
    return () => clearTimeout(t);
  }, []);
  return null;
}
