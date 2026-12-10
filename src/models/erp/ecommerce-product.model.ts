import { Schema, type Connection } from "mongoose";
import { ERP_BARCODE_COLLECTIONS } from "@/lib/erp-mapping";
import { getModel, readOnlyGuard, type AnyDoc } from "../_util";

/**
 * RetailERP `ecommerceproduct` — the e-commerce record of an ERP item (which
 * barcodes it carries, classifications, display name, SEO, publish state).
 *
 * Read-only from the website (`readOnlyGuard(…, true)`); no indexes are ever
 * created in the ERP database (`autoIndex` / `autoCreate` off). `strict: false`
 * keeps any extra path the ERP adds.
 */
export const EcommerceProductSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "business", required: true, index: true },
    itemId: { type: Schema.Types.ObjectId, ref: "item", required: true, index: true },
    /** The barcode whose per-barcode fields this row carries. */
    barcode: { type: String, default: "", index: true },
    /** Additional barcodes linked to the same item (never field owners). */
    barcodes: { type: [String], default: [] },
    /** Barcodes ticked "Show in E-commerce". Undefined on legacy rows. */
    publishedBarcodes: { type: [String], default: undefined },
    ecommItemCode: { type: String, default: "", index: true },
    productType: { type: String, default: "" },
    byWeave: { type: [Schema.Types.ObjectId], ref: "productClassificationOption", default: [] },
    byFabric: { type: [Schema.Types.ObjectId], ref: "productClassificationOption", default: [] },
    byCraft: { type: [Schema.Types.ObjectId], ref: "productClassificationOption", default: [] },
    byOccasion: { type: [Schema.Types.ObjectId], ref: "productClassificationOption", default: [] },
    byColour: { type: [Schema.Types.ObjectId], ref: "productClassificationOption", default: [] },
    weaveDescription: { type: String, default: "" },
    fabricDescription: { type: String, default: "" },
    craftDescription: { type: String, default: "" },
    occasionDescription: { type: String, default: "" },
    colourDescription: { type: String, default: "" },
    printDescriptionOverride: { type: String, default: "" },
    displayName: { type: String, default: "" },
    slug: { type: String, default: "" },
    seoTitle: { type: String, default: "" },
    seoDescription: { type: String, default: "" },
    ecommOffPercent: { type: Number, default: null, min: 0, max: 100 },
    barcodePriceOverride: { type: Number, default: null, min: 0 },
    barcodeQtyOverride: { type: Number, default: null, min: 0 },
    barcodeStatusOverride: { type: String, default: "" },
    isFeatured: { type: Boolean, default: false },
    salesCount: { type: Number, default: 0, min: 0 },
    image: { type: String, default: "" },
    additionalImages: { type: [String], default: [] },
    status: { type: String, enum: ["draft", "active", "archived"], default: "draft", index: true },
    isPublished: { type: Boolean, default: false, index: true },
  },
  {
    strict: false,
    timestamps: true,
    collection: ERP_BARCODE_COLLECTIONS.ecommerceProducts,
    autoIndex: false,
    autoCreate: false,
  },
);

/* Documentation of the ERP's own indexes — never created from the website (autoIndex: false). */
EcommerceProductSchema.index({ businessId: 1, itemId: 1 }, { unique: true });
EcommerceProductSchema.index({ businessId: 1, slug: 1 });

readOnlyGuard(EcommerceProductSchema, true);

export const EcommerceProductModel = (conn: Connection) =>
  getModel<AnyDoc>(conn, "ErpEcommerceProduct", EcommerceProductSchema);
