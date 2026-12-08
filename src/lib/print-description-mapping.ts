export interface PrintDescriptionWorkbookRow {
  rowNumber: number;
  barcode: string;
  printDescription: string;
}

export interface PrintDescriptionMapping {
  barcode: string;
  printDescription: string;
  sourceRows: number[];
}

export interface PrintDescriptionConflict {
  barcode: string;
  descriptions: string[];
  sourceRows: number[];
}

export function overlayPrintDescriptions<T extends { sku: string; printDescription?: string }>(
  items: readonly T[],
  descriptions: ReadonlyMap<string, string>,
): T[] {
  return items.map((item) => {
    const description = descriptions.get(item.sku.trim().toUpperCase())?.trim();
    return description ? { ...item, printDescription: description } : item;
  });
}

export function buildPrintDescriptionMappings(rows: readonly PrintDescriptionWorkbookRow[]) {
  const grouped = new Map<
    string,
    { sourceRows: number[]; descriptions: Map<string, number[]> }
  >();
  let rowsWithBarcode = 0;

  for (const row of rows) {
    const barcode = row.barcode.trim().toUpperCase();
    if (!barcode) continue;
    rowsWithBarcode += 1;

    let entry = grouped.get(barcode);
    if (!entry) {
      entry = { sourceRows: [], descriptions: new Map() };
      grouped.set(barcode, entry);
    }
    entry.sourceRows.push(row.rowNumber);

    const printDescription = row.printDescription.trim();
    if (!printDescription) continue;
    const sourceRows = entry.descriptions.get(printDescription) ?? [];
    sourceRows.push(row.rowNumber);
    entry.descriptions.set(printDescription, sourceRows);
  }

  const mappings = new Map<string, PrintDescriptionMapping>();
  const missingDescriptions: { barcode: string; sourceRows: number[] }[] = [];
  const conflicts: PrintDescriptionConflict[] = [];

  for (const [barcode, entry] of grouped) {
    const descriptions = [...entry.descriptions.entries()];
    if (descriptions.length === 0) {
      missingDescriptions.push({ barcode, sourceRows: entry.sourceRows });
    } else if (descriptions.length > 1) {
      conflicts.push({
        barcode,
        descriptions: descriptions.map(([description]) => description),
        sourceRows: entry.sourceRows,
      });
    } else {
      const [printDescription] = descriptions[0];
      mappings.set(barcode, {
        barcode,
        printDescription,
        sourceRows: entry.sourceRows,
      });
    }
  }

  return {
    rowsProcessed: rows.length,
    rowsWithBarcode,
    rowsWithoutBarcode: rows.length - rowsWithBarcode,
    uniqueBarcodes: grouped.size,
    mappings,
    missingDescriptions,
    conflicts,
  };
}
