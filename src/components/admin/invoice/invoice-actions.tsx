"use client";

import Link from "next/link";

const btn =
  "rounded-sm border border-line px-4 py-2 text-xs font-semibold uppercase tracking-widest transition hover:bg-ivory";

/**
 * Print and PDF both use the browser's print dialog: pick the 80mm thermal printer, or
 * "Save as PDF". The page size is measured from the rendered receipt so a PDF is one
 * receipt-sized page instead of a split A4.
 */
export function InvoiceActions({ orderNo, invoiceNo }: { orderNo: string; invoiceNo: string }) {
  function printReceipt() {
    const sheet = document.querySelector(".invoice-sheet") as HTMLElement | null;
    const heightMm = sheet ? Math.ceil((sheet.getBoundingClientRect().height / 96) * 25.4) + 4 : 300;
    let style = document.getElementById("invoice-page-size") as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement("style");
      style.id = "invoice-page-size";
      document.head.appendChild(style);
    }
    style.textContent = `@page { size: 80mm ${heightMm}mm; margin: 0; }`;

    const previous = document.title;
    document.title = invoiceNo.replace(/[\\/]+/g, "-");
    window.print();
    document.title = previous;
    style.remove();
  }

  return (
    <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-2 border-b border-line bg-white/95 px-3 py-3 backdrop-blur">
      <button type="button" onClick={printReceipt} className="rounded-sm bg-olive px-4 py-2 text-xs font-semibold uppercase tracking-widest text-white hover:opacity-90">
        Print Invoice
      </button>
      <button type="button" onClick={printReceipt} className={btn}>
        Download PDF
      </button>
      <Link href={`/admin/orders/${encodeURIComponent(orderNo)}`} className={btn}>
        Back to Order
      </Link>
      <span className="w-full text-center text-[11px] text-muted sm:w-auto">
        Choose your 80mm printer, or “Save as PDF” in the print dialog.
      </span>
    </div>
  );
}
