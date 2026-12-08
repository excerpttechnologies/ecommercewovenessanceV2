# Product Image Cleanup Audit

Audit date: 2026-12-08

## Scope

The audit inspected the eligible product image library across all storefront category groups,
including Sarees, Fabrics, Plain Fabrics, Dupatta, Best Buy, Pre-cut Fabrics, Pavada,
Unstitched Suits, related gallery references, and image fallbacks.

## Results

- Eligible storefront barcodes inspected across category runs: 2,309
- Unique barcodes represented in the image audit: 2,309
- Unique image references audited: 2,296
- Gallery/image audit rows exported: 2,508
- Downloadable, visually reviewed image references: 1,731
- Contact sheets generated: 28
- Receipt-containing images identified: 0
- Images removed from customer-facing galleries: 0
- Clean replacement images used: 0
- Products without a loadable/reference image: 4
- Products requiring manual image replacement: 4

The four products without a usable image reference are `9A1997`, `9A1118`, `8A4002`, and
`8A3996`. Their product records and inventory data are preserved. Storefront cards now keep
the product and render the standard Photo unavailable/placeholder treatment.

The audit also has 565 ERP-host image references that could not be downloaded by the
machine-readable audit. These are marked for manual verification and are not automatically
excluded. No valid or ambiguous image was removed without a visual confirmation.

## Implementation

- Added a persistent website-owned `productImageExclusions` MongoDB collection for
  barcode-scoped customer-facing image exclusions.
- Added exact image-reference normalization so expiring query strings do not prevent matching.
- Updated barcode catalogue galleries and repository cards to filter excluded references.
- Excluded references are retained in source storage/ERP records; customer-facing galleries
  use clean alternatives or the standard placeholder.
- Added regression coverage for clean alternatives and excluded barcode fallbacks.

## Modified fields

- `ProductWebMeta.extraImages`: existing clean website-owned alternatives continue to merge.
- `ProductWebMeta.galleryPrimaryImage`: existing primary override remains supported.
- `productImageExclusions.sku`: barcode/product code.
- `productImageExclusions.imageUrl`: original source reference.
- `productImageExclusions.reason`: receipt, slip, handwritten note, inspection form,
  measurement sheet, identification card, or other paper document.
- `productImageExclusions.status`: `excluded`.

No product records, prices, descriptions, categories, inventory quantities, variants, or
barcode fields were modified.
