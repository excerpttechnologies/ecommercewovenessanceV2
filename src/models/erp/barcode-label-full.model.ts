import { Schema, type Connection } from "mongoose";
import { ERP_BARCODE_COLLECTIONS } from "@/lib/erp-mapping";
import { getModel, readOnlyGuard, type AnyDoc } from "../_util";

/**
 * RetailERP `barcodeLabel` — the FULL schema, as the ERP declares it (every
 * path of a unit: pricing columns, lifecycle, genealogy, IC billing …).
 *
 * The website only ever READS this collection (`readOnlyGuard(…, true)` blocks
 * every write) and never creates indexes in the ERP database (`autoIndex` and
 * `autoCreate` are off) — the `.index()` calls below only document what the ERP
 * already has.
 *
 * `sm` is the field the storefront reads to decide the "Silk Certified" badge
 * (see lib/silk-mark.ts and lib/silk-certified.ts). `silkMark` is the separate
 * Silk Mark column of the Barcode Generation grid.
 *
 * The slimmer `BarcodeLabelModel` (barcode-label.model.ts) stays as the model the
 * catalogue queries use; this one is for lookups that need any other path.
 */

/** A unit's lifecycle. */
export const BARCODE_STATUS = {
  IN_STOCK: "IN_STOCK",
  IN_TRANSIT: "IN_TRANSIT",
  SOLD: "SOLD",
  RETURN_IN_TRANSIT: "RETURN_IN_TRANSIT",
  VOID: "VOID",
  HISTORY: "HISTORY",
  MERGED: "MERGED",
} as const;

/** One row of the other ERP's stock movement list for a barcode (history only). */
const sourceMovementSchema = new Schema(
  {
    key: { type: String, default: "" },
    location: { type: String, default: "" },
    locationId: { type: Schema.Types.ObjectId, ref: "companyLocation", default: null },
    docDate: { type: Date, default: null },
    docType: { type: String, default: "" },
    docNo: { type: String, default: "" },
    party: { type: String, default: "" },
    particulars: { type: String, default: "" },
    stockPoint: { type: String, default: "" },
    stockPointId: { type: Schema.Types.ObjectId, ref: "stockPoint", default: null },
    receipts: { type: Number, default: 0 },
    issues: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    qty: { type: Number, default: 0 },
    finalPrice: { type: Number, default: 0 },
    netAmount: { type: Number, default: 0 },
    signedQty: { type: Number, default: 0 },
  },
  { _id: false },
);

/** The other ERP's stock-by-location summary for a barcode. */
const sourceStockSchema = new Schema(
  {
    location: { type: String, default: "" },
    locationId: { type: Schema.Types.ObjectId, ref: "companyLocation", default: null },
    stockPoint: { type: String, default: "" },
    stockPointId: { type: Schema.Types.ObjectId, ref: "stockPoint", default: null },
    qty: { type: Number, default: 0 },
  },
  { _id: false },
);

export const BarcodeLabelFullSchema = new Schema(
  {
    grcId: { type: String, default: "", index: true },
    supplierId: { type: String, default: "" },
    groupId: { type: String, default: "" },
    oldBarcode: { type: String, default: "" },
    itemCode: { type: String, default: "", index: true },
    batchUnique: { type: String, default: "" },
    billSlNo: { type: String, default: "" },
    seq: { type: String, default: "" },
    dummy: { type: String, default: "" },
    supplierDescription: { type: String, default: "" },
    qty: { type: String, default: "" },
    /** How many cuts the received metreage was split into. */
    noOfCuts: { type: String, default: "" },
    /** The screen's own id for the row this unit was created from (identity only). */
    clientRowId: { type: String, default: "" },
    uom: { type: String, default: "" },
    hsn: { type: String, default: "" },
    purRate: { type: String, default: "" },
    /** purRate written through the Purchase Rate Code Master (print only). */
    encodedPurRate: { type: String, default: "" },
    disc: { type: String, default: "" },
    finalNet: { type: String, default: "" },
    gst: { type: String, default: "" },
    printDescription: { type: String, default: "" },
    retailPrice: { type: String, default: "" },
    disc2: { type: String, default: "" },
    offerPrice: { type: String, default: "" },
    wspPrice: { type: String, default: "" },
    dpPrice: { type: String, default: "" },
    /* The rest of the Barcode Generation ITEMS grid's columns. */
    totalMtr: { type: String, default: "" },
    discountType: { type: String, default: "" },
    discount: { type: String, default: "" },
    disc1: { type: String, default: "" },
    wsp: { type: String, default: "" },
    dp: { type: String, default: "" },
    rspOfferPct: { type: String, default: "" },
    wspOfferPct: { type: String, default: "" },
    dpOfferPct: { type: String, default: "" },
    markupRSP: { type: String, default: "" },
    markupWSP: { type: String, default: "" },
    markupDP: { type: String, default: "" },
    goodsType: { type: String, default: "" },
    /** Silk certification marker — drives the storefront "Silk Certified" badge. */
    sm: { type: String, default: "" },
    p_m_f: { type: String, default: "" },
    fma: { type: String, default: "" },
    silkMark: { type: String, default: "" },
    barcodeGenerated: { type: String, default: "", index: true },
    customFields: { type: Schema.Types.Mixed, default: {} },
    /** Where a unit came from when it was NOT received on a GRC here. */
    source: { type: String, default: "" },
    designNo: { type: String, default: "" },
    supplierTaxRegion: { type: String, default: "" },
    sourceMovements: { type: [sourceMovementSchema], default: undefined },
    sourceStock: { type: [sourceStockSchema], default: undefined },
    sourceTotals: { type: Schema.Types.Mixed, default: undefined },
    sourcePayload: { type: String, default: undefined },

    /* Staff-uploaded product photo. */
    imageUrl: { type: String, default: "" },
    filePath: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    originalName: { type: String, default: "" },

    businessId: { type: String, default: "", index: true },
    companyId: { type: Schema.Types.ObjectId, ref: "business", default: null, index: true },
    locationId: { type: String, default: "" },
    finYear: { type: String, default: "" },

    /* ============================================== lifecycle ===== */

    /** The unit's own barcode number ("9A1135"). NOT the composed barcodeGenerated. */
    barcodeNo: { type: String, default: "", index: true },

    itemId: { type: Schema.Types.ObjectId, ref: "item", default: null, index: true },
    itemName: { type: String, default: "" },

    /** 'PC' or 'MTR'. */
    uomType: { type: String, default: "PC" },
    uomId: { type: Schema.Types.ObjectId, ref: "uom", default: null },

    /** 'batch' - one barcode stands for the whole quantity; 'unique' - exactly one unit. */
    batchType: { type: String, default: "unique", index: true },

    /** The quantity this single barcode represents, as a number. */
    qtyNum: { type: Number, default: 1 },

    /* Opening stock audit fields from HSR Excel import */
    openingQty: { type: Number, default: 0 },
    hsrPurPrice: { type: Number, default: 0 },

    stockDate: { type: Date, default: null },
    stockAge: { type: Number, default: null },

    batchNo: { type: String, default: "" },
    serialNo: { type: String, default: "" },

    /* ------------------------------------------ current state ---- */
    status: { type: String, default: BARCODE_STATUS.IN_STOCK, index: true },
    currentLocationId: { type: Schema.Types.ObjectId, ref: "companyLocation", default: null, index: true },
    currentBusinessId: { type: Schema.Types.ObjectId, ref: "business", default: null, index: true },
    currentStockPointId: { type: Schema.Types.ObjectId, ref: "stockPoint", default: null },

    /* ---------------------------------------- document references --- */
    grcNo: { type: String, default: "" },
    transferId: { type: Schema.Types.ObjectId, default: null, index: true },
    transferNo: { type: String, default: "" },
    receivedId: { type: Schema.Types.ObjectId, default: null },
    returnId: { type: Schema.Types.ObjectId, default: null, index: true },
    returnReason: { type: String, default: "" },
    billingId: { type: Schema.Types.ObjectId, default: null },
    billingNo: { type: String, default: "" },
    soldAt: { type: Date, default: null },

    /* ------------------------ barcode genealogy (Tools > Barcode Split) -- */
    parentBarcodeId: { type: Schema.Types.ObjectId, ref: "barcodeLabel", default: null, index: true },
    rootBarcodeId: { type: Schema.Types.ObjectId, ref: "barcodeLabel", default: null, index: true },
    splitId: { type: Schema.Types.ObjectId, ref: "barcodeSplit", default: null, index: true },
    splitFromBarcodeNo: { type: String, default: "" },
    splitDepth: { type: Number, default: 0 },
    splitChildCount: { type: Number, default: 0 },
    totalSplitQty: { type: Number, default: 0 },

    /* Barcode Merge */
    mergeId: { type: Schema.Types.ObjectId, ref: "barcodeMerge", default: null, index: true },
    mergedFromBarcodes: { type: [String], default: undefined },
    mergedIntoBarcodeNo: { type: String, default: "" },

    /** Selling Price entered for a split / merge barcode. */
    sellingPrice: { type: String, default: "" },

    /* ------------------- inter company consignment billing ------ */
    sourceBarcodeId: { type: String, default: "" },
    icChallanId: { type: String, default: "", index: true },
    icChallanNo: { type: String, default: "" },
    icBilledId: { type: Schema.Types.ObjectId, default: null, index: true },
    icBilledNo: { type: String, default: "" },

    /** Every sale of this row: { invoiceId, invoiceNo, qty, at, returnedQty, icBilledId, icBilledNo }. */
    sales: { type: [Schema.Types.Mixed], default: undefined },
  },
  {
    timestamps: true,
    collection: ERP_BARCODE_COLLECTIONS.labels,
    autoIndex: false,
    autoCreate: false,
  },
);

/* Documentation of the ERP's own indexes — never created from the website (autoIndex: false). */
BarcodeLabelFullSchema.index({ barcodeNo: 1, businessId: 1 });
BarcodeLabelFullSchema.index({ barcodeGenerated: 1, businessId: 1 });
BarcodeLabelFullSchema.index({ oldBarcode: 1, businessId: 1 });
BarcodeLabelFullSchema.index({ status: 1, businessId: 1 });
BarcodeLabelFullSchema.index({ businessId: 1, status: 1, currentLocationId: 1 });
BarcodeLabelFullSchema.index({ businessId: 1, itemCode: 1, status: 1 });
BarcodeLabelFullSchema.index({ transferId: 1, status: 1 });
BarcodeLabelFullSchema.index({ billingId: 1 });
BarcodeLabelFullSchema.index({ icChallanId: 1, status: 1 });
BarcodeLabelFullSchema.index({ createdAt: -1 });

readOnlyGuard(BarcodeLabelFullSchema, true);

export const BarcodeLabelFullModel = (conn: Connection) =>
  getModel<AnyDoc>(conn, "ErpBarcodeLabelFull", BarcodeLabelFullSchema);
