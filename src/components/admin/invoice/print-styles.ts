/** A4 print rules shared by both invoice preview pages (pure black & white, printable inside 8mm margins). */
export const A4_PRINT_CSS = `
  @page { size: A4 portrait; margin: 8mm; }
  html, body { background: #ececec; }
  .invoice-sheet { box-shadow: 0 1px 14px rgba(0,0,0,0.14); }
  .shipping-invoice-sheet { box-shadow: 0 1px 14px rgba(0,0,0,0.14); }
  @media print {
    html, body { background: #fff !important; color: #000 !important; }
    .no-print { display: none !important; }
    .invoice-print-root { min-height: 0 !important; background: #fff !important; }
    .invoice-print-root main { padding: 0 !important; }
    .invoice-sheet,
    .shipping-invoice-sheet {
      box-shadow: none !important;
      margin: 0 auto !important;
      width: 100% !important;
      max-width: 194mm !important;
      min-height: 0 !important;
      padding: 0 !important;
      background: #fff !important;
      color: #000 !important;
    }
    .invoice-sheet *, .shipping-invoice-sheet * {
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    thead { display: table-header-group; }
    tr, img, svg { page-break-inside: avoid; break-inside: avoid; }
  }
`;

/**
 * Combined "Print Both" sheet: page 1 is the tax invoice, page 2 is the A4 shipping
 * invoice. Named @page rules give each document its own A4 page inside a single print job.
 */
export const BOTH_PRINT_CSS = `
  @page tax { size: A4 portrait; margin: 8mm; }
  @page label { size: A4 portrait; margin: 8mm; }
  html, body { background: #ececec; }
  .invoice-sheet, .shipping-invoice-sheet { box-shadow: 0 1px 14px rgba(0,0,0,0.14); }
  @media print {
    html, body { background: #fff !important; color: #000 !important; }
    .no-print { display: none !important; }
    .invoice-print-root { min-height: 0 !important; background: #fff !important; }
    .invoice-print-root main { padding: 0 !important; }
    .doc-tax { page: tax; break-after: page; }
    .doc-label { page: label; }
    .doc-tax .invoice-sheet,
    .doc-label .shipping-invoice-sheet {
      box-shadow: none !important;
      margin: 0 auto !important;
      width: 100% !important;
      max-width: 194mm !important;
      min-height: 0 !important;
      padding: 0 !important;
      background: #fff !important;
      color: #000 !important;
    }
    .doc-tax .invoice-sheet *,
    .doc-label .shipping-invoice-sheet * {
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    tr, img, svg { page-break-inside: avoid; break-inside: avoid; }
  }
`;
