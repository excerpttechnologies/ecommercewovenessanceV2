import { describe, expect, it } from "vitest";
import { buildPrintDescriptionMappings, overlayPrintDescriptions } from "@/lib/print-description-mapping";

describe("buildPrintDescriptionMappings", () => {
  it("deduplicates consistent barcode descriptions and reports missing or conflicting rows", () => {
    const audit = buildPrintDescriptionMappings([
      { rowNumber: 2, barcode: " 9a2552 ", printDescription: " FAUX, FANCY FABRIC " },
      { rowNumber: 3, barcode: "9A2552", printDescription: "FAUX, FANCY FABRIC" },
      { rowNumber: 4, barcode: "7A1329", printDescription: "FAUX, BANARASI WEAVE SAREE" },
      { rowNumber: 5, barcode: "7A1329", printDescription: "PURE DUPION SILK, BANARASI WEAVE SAREE" },
      { rowNumber: 6, barcode: "8A0001", printDescription: "" },
      { rowNumber: 7, barcode: "", printDescription: "IGNORED WITHOUT BARCODE" },
    ]);

    expect(audit.rowsProcessed).toBe(6);
    expect(audit.rowsWithBarcode).toBe(5);
    expect(audit.rowsWithoutBarcode).toBe(1);
    expect(audit.uniqueBarcodes).toBe(3);
    expect(audit.mappings.get("9A2552")).toEqual({
      barcode: "9A2552",
      printDescription: "FAUX, FANCY FABRIC",
      sourceRows: [2, 3],
    });
    expect(audit.conflicts).toEqual([{
      barcode: "7A1329",
      descriptions: ["FAUX, BANARASI WEAVE SAREE", "PURE DUPION SILK, BANARASI WEAVE SAREE"],
      sourceRows: [4, 5],
    }]);
    expect(audit.missingDescriptions).toEqual([{ barcode: "8A0001", sourceRows: [6] }]);
  });
});

describe("overlayPrintDescriptions", () => {
  it("adds barcode descriptions without replacing existing item fields", () => {
    const items = [
      { sku: "9a2588", name: "4-SRT", printDescription: "" },
      { sku: "8A2837", name: "Suit" },
    ];
    const result = overlayPrintDescriptions(items, new Map([
      ["9A2588", "FAUX, FANCY FABRIC"],
    ]));

    expect(result[0]).toEqual({
      sku: "9a2588",
      name: "4-SRT",
      printDescription: "FAUX, FANCY FABRIC",
    });
    expect(result[1]).toBe(items[1]);
  });
});
