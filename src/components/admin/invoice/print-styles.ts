/** A4 print rules shared by both invoice preview pages. */
export const A4_PRINT_CSS = `
  @page { size: A4 portrait; margin: 0; }
  html, body { background: #ececec; }
  .invoice-sheet { box-shadow: 0 1px 14px rgba(0,0,0,0.14); }
  @media print {
    html, body { background: #fff !important; }
    .no-print { display: none !important; }
    .invoice-print-root { min-height: 0 !important; background: #fff !important; }
    .invoice-print-root main { padding: 0 !important; }
    .invoice-sheet {
      box-shadow: none !important;
      margin: 0 !important;
      width: 210mm !important;
      min-height: 0 !important;
      padding: 10mm !important;
    }
    .invoice-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    thead { display: table-header-group; }
    tr, img, svg { page-break-inside: avoid; break-inside: avoid; }
  }
`;
