import "dotenv/config";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { closeConnections, getErpConnection, getWebConnection, redactMongoUri } from "@/lib/db";
import { buildPrintDescriptionMappings } from "@/lib/print-description-mapping";
import {
  BARCODE_LABEL_FIELDS as B,
  ERP_BARCODE_COLLECTIONS,
} from "@/lib/erp-mapping";
import {
  ProductPrintDescriptionModel,
  ProductWebMetaModel,
} from "@/models/web/content.models";
import type { AnyDoc } from "@/models/_util";

const workbookRowSchema = z.object({
  rowNumber: z.number().int().positive(),
  barcode: z.string(),
  printDescription: z.string(),
});

function readWorkbookRows(workbookPath: string) {
  const extractor = path.resolve(process.cwd(), "scripts", "read-print-description-workbook.py");
  const python = process.env.PYTHON || "python";
  const output = execFileSync(python, [extractor, workbookPath], {
    cwd: process.cwd(),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const parsedRows = z.array(workbookRowSchema).safeParse(JSON.parse(output) as unknown);
  if (!parsedRows.success) {
    throw new Error(`Workbook parser returned invalid rows: ${parsedRows.error.message}`);
  }
  return parsedRows.data;
}

function parseArguments() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log("Usage: npx tsx scripts/import-print-descriptions.ts <workbook.xlsx> [--apply] [--report-dir <directory>]");
    return null;
  }

  const workbookArg = args.find((arg) => !arg.startsWith("--"));
  if (!workbookArg) {
    throw new Error("Provide the workbook path. Use --help for usage.");
  }
  const reportDirIndex = args.indexOf("--report-dir");
  const reportRoot = reportDirIndex >= 0 ? args[reportDirIndex + 1] : undefined;
  if (reportDirIndex >= 0 && !reportRoot) {
    throw new Error("--report-dir requires a directory path.");
  }

  return {
    workbookPath: path.resolve(workbookArg),
    apply: args.includes("--apply"),
    reportRoot: reportRoot ? path.resolve(reportRoot) : undefined,
  };
}

async function main() {
  const options = parseArguments();
  if (!options) return;
  if (!existsSync(options.workbookPath)) {
    throw new Error(`Workbook not found: ${options.workbookPath}`);
  }

  console.log("Reading workbook and validating barcode mappings...");
  const rows = readWorkbookRows(options.workbookPath);
  const audit = buildPrintDescriptionMappings(rows);
  const candidates = [...audit.mappings.values()];
  const candidateBarcodes = candidates.map((mapping) => mapping.barcode);
  console.log(`Validated ${audit.rowsProcessed} worksheet rows; checking ${candidateBarcodes.length} unambiguous barcodes against the databases...`);
  const [erpConnection, webConnection] = await Promise.all([
    getErpConnection(),
    getWebConnection(),
  ]);
  if (!erpConnection.db || !webConnection.db) {
    throw new Error("Could not open the ERP and website databases.");
  }

  const labelRows = candidateBarcodes.length
    ? await erpConnection.db
        .collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.labels)
        .find(
          { [B.barcode]: { $in: candidateBarcodes } },
          { projection: { [B.barcode]: 1, [B.printDescription]: 1 } },
        )
        .sort({ _id: -1 })
        .toArray()
    : [];
  const labelsByBarcode = new Map<string, string>();
  for (const label of labelRows) {
    const barcode = String(label[B.barcode] ?? "").trim().toUpperCase();
    if (!barcode || labelsByBarcode.has(barcode)) continue;
    labelsByBarcode.set(barcode, String(label[B.printDescription] ?? "").trim());
  }

  const PrintDescriptions = ProductPrintDescriptionModel(webConnection);
  const WebMeta = ProductWebMetaModel(webConnection);
  const [existingRecords, webMetaRecords] = candidateBarcodes.length
    ? await Promise.all([
        PrintDescriptions.find(
          { barcode: { $in: candidateBarcodes } },
          { barcode: 1, printDescription: 1, sourceWorkbook: 1, sourceRow: 1 },
        ).lean(),
        WebMeta.find(
          { sku: { $in: candidateBarcodes } },
          { sku: 1, printDescriptionOverride: 1 },
        ).lean(),
      ])
    : [[], []];

  const existingByBarcode = new Map<string, (typeof existingRecords)[number]>();
  for (const record of existingRecords) {
    const barcode = record.barcode.toUpperCase();
    if (existingByBarcode.has(barcode)) {
      throw new Error(`Duplicate website print-description records exist for ${barcode}; no updates were made.`);
    }
    existingByBarcode.set(barcode, record);
  }
  const metaByBarcode = new Map(
    webMetaRecords.map((record) => [record.sku.toUpperCase(), record.printDescriptionOverride?.trim() ?? ""]),
  );

  const matched = candidates.filter((mapping) => labelsByBarcode.has(mapping.barcode));
  const unmatchedBarcodes = candidates
    .filter((mapping) => !labelsByBarcode.has(mapping.barcode))
    .map((mapping) => mapping.barcode);
  const alreadyCorrect = matched.filter((mapping) => {
    const existing = existingByBarcode.get(mapping.barcode)?.printDescription.trim();
    if (existing) return existing === mapping.printDescription;
    const labelDescription = labelsByBarcode.get(mapping.barcode)?.trim();
    const webMetaDescription = metaByBarcode.get(mapping.barcode);
    return labelDescription === mapping.printDescription
      && (!webMetaDescription || webMetaDescription === mapping.printDescription);
  }).length;
  const sourceWorkbook = path.basename(options.workbookPath);
  const planned = matched.filter((mapping) => {
    const existing = existingByBarcode.get(mapping.barcode);
    return !existing
      || existing.printDescription !== mapping.printDescription
      || existing.sourceWorkbook !== sourceWorkbook
      || existing.sourceRow !== mapping.sourceRows[0];
  });
  const plannedBarcodes = new Set(planned.map((mapping) => mapping.barcode));

  const reportRoot = options.reportRoot ?? path.dirname(options.workbookPath);
  mkdirSync(reportRoot, { recursive: true });
  const runDirectory = mkdtempSync(path.join(reportRoot, "print-description-import-"));
  const preview = {
    workbook: sourceWorkbook,
    mode: options.apply ? "apply" : "dry-run",
    summary: {
      excelRowsProcessed: audit.rowsProcessed,
      rowsWithBarcode: audit.rowsWithBarcode,
      uniqueBarcodes: audit.uniqueBarcodes,
      uniqueBarcodesWithDescriptions: candidates.length + audit.conflicts.length,
      validUniqueMappings: candidates.length,
      matchedBarcodes: matched.length,
      unmatchedBarcodes: unmatchedBarcodes.length,
      missingDescriptions: audit.missingDescriptions.length,
      conflictingBarcodes: audit.conflicts.length,
      alreadyCorrectBeforeImport: alreadyCorrect,
      plannedDatabaseWrites: planned.length,
    },
    conflicts: audit.conflicts,
    missingDescriptionBarcodes: audit.missingDescriptions,
    unmatchedBarcodes,
    records: matched.map((mapping) => ({
      ...mapping,
      currentPrintDescription:
        existingByBarcode.get(mapping.barcode)?.printDescription
        || metaByBarcode.get(mapping.barcode)
        || labelsByBarcode.get(mapping.barcode)
        || "",
      action: plannedBarcodes.has(mapping.barcode) ? "upsert" : "already-current",
    })),
  };
  writeFileSync(path.join(runDirectory, "preview.json"), JSON.stringify(preview, null, 2), "utf8");

  let writeCounts = { inserted: 0, modified: 0 };
  if (options.apply) {
    const affectedBarcodes = matched.map((mapping) => mapping.barcode);
    const backup = {
      createdAt: new Date().toISOString(),
      workbook: sourceWorkbook,
      affectedBarcodes,
      previousMappings: existingRecords.map((record) => ({
        barcode: record.barcode,
        printDescription: record.printDescription,
        sourceWorkbook: record.sourceWorkbook,
        sourceRow: record.sourceRow,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      })),
    };
    writeFileSync(path.join(runDirectory, "database-backup.json"), JSON.stringify(backup, null, 2), "utf8");

    if (planned.length) {
      await PrintDescriptions.collection.createIndex(
        { barcode: 1 },
        { unique: true, name: "barcode_unique" },
      );
      const result = await PrintDescriptions.bulkWrite(
        planned.map((mapping) => ({
          updateOne: {
            filter: { barcode: mapping.barcode },
            update: {
              $set: {
                printDescription: mapping.printDescription,
                sourceWorkbook,
                sourceRow: mapping.sourceRows[0],
              },
              $setOnInsert: { barcode: mapping.barcode },
            },
            upsert: true,
          },
        })),
        { ordered: true },
      );
      writeCounts = {
        inserted: result.upsertedCount,
        modified: result.modifiedCount,
      };
    }

    const verifiedRecords = matched.length
      ? await PrintDescriptions.find(
          { barcode: { $in: matched.map((mapping) => mapping.barcode) } },
          { barcode: 1, printDescription: 1, _id: 0 },
        ).lean()
      : [];
    const verifiedByBarcode = new Map(
      verifiedRecords.map((record) => [record.barcode.toUpperCase(), record.printDescription]),
    );
    const mismatches = matched.filter(
      (mapping) => verifiedByBarcode.get(mapping.barcode) !== mapping.printDescription,
    );
    if (mismatches.length) {
      throw new Error(`Post-import verification failed for ${mismatches.length} barcodes. Backup: ${runDirectory}`);
    }
  }

  const summary = {
    ...preview.summary,
    mode: options.apply ? "apply" : "dry-run",
    printDescriptionsUpdated: options.apply ? writeCounts.inserted + writeCounts.modified : 0,
    inserted: options.apply ? writeCounts.inserted : 0,
    modified: options.apply ? writeCounts.modified : 0,
    reportDirectory: runDirectory,
  };
  writeFileSync(path.join(runDirectory, "summary.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Print-description import failed: ${redactMongoUri(message)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeConnections();
  });
