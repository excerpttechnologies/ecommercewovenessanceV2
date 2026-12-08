# Barcode Print Description Import

The storefront reads barcode-specific descriptions from the website-owned
`productPrintDescriptions` collection. RetailERP's `barcodeLabel` collection
remains read-only. Imported descriptions take precedence over ERP label text and
website display descriptions; product titles, names, prices, stock, and images
are not changed.

## Import a workbook

The workbook must contain an `Item Wise Summary` sheet with `Print Description`
in column L and `Barcode` in column M. Install Python's `openpyxl` package if it
is not already available:

```powershell
python -m pip install openpyxl
```

Run a preview first; this checks barcode matches against both databases and
writes a JSON preview, but makes no database changes:

```powershell
npx tsx scripts/import-print-descriptions.ts "C:\path\V2JNRFinal1.xlsx" --report-dir "C:\path\reports"
```

After reviewing the preview, apply the import:

```powershell
npx tsx scripts/import-print-descriptions.ts "C:\path\V2JNRFinal1.xlsx" --apply --report-dir "C:\path\reports"
```

Each apply run saves `preview.json`, `summary.json`, and
`database-backup.json` in a unique `print-description-import-*` directory before
writing. The import is idempotent. Duplicate rows with the same description
collapse to one barcode mapping. Barcodes with conflicting descriptions and
barcodes with no description are reported and skipped; do not resolve a
conflict without verifying the source workbook.
