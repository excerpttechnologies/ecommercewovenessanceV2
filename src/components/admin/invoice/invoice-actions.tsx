"use client";

import Link from "next/link";

const btn =
  "rounded-sm border border-line px-4 py-2 text-xs font-semibold uppercase tracking-widest transition hover:bg-ivory";

/**
 * Print and Download PDF both use the browser print dialog on an A4 page: pick the printer,
 * or "Save as PDF". No page-size measuring is needed because both documents are A4.
 */
export function InvoiceActions({ orderNo, invoiceNo, kind }: { orderNo: string; invoiceNo: string; kind: "tax" | "shipping" | "both" }) {
  function printDocument() {
    const previous = document.title;
    document.title = invoiceNo.replace(/[\\/]+/g, "-");
    window.print();
    document.title = previous;
  }

  return (
    <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-2 border-b border-line bg-white/95 px-3 py-3 backdrop-blur">
      <button type="button" onClick={printDocument} className="rounded-sm bg-olive px-4 py-2 text-xs font-semibold uppercase tracking-widest text-white hover:opacity-90">
        Print {kind === "tax" ? "Tax Invoice" : kind === "shipping" ? "Shipping Invoice" : "Both Documents"}
      </button>
      <button type="button" onClick={printDocument} className={btn}>
        Download PDF
      </button>
      <Link href={`/admin/orders/${encodeURIComponent(orderNo)}`} className={btn}>
        Back to Order
      </Link>
      <span className="w-full text-center text-[11px] text-muted sm:w-auto">
        {kind === "shipping"
          ? "Compact parcel page (200 × 120 mm). "
          : kind === "both"
            ? "Page 1: A4 tax invoice · Page 2: 200 × 120 mm shipping label. "
            : "A4 page. "}
        Choose your printer, or “Save as PDF” in the print dialog.
      </span>
    </div>
  );
}
