import { Schema, type Connection } from "mongoose";
import { getModel, type AnyDoc } from "../_util";

/**
 * Website-owned invoices. One document per order (unique `orderNo`), the number is issued from an
 * atomic sequence and the billing snapshot is stored so later product/price edits cannot change an
 * invoice that was already issued.
 */
export const InvoiceSchema = new Schema(
  {
    invoiceNo: { type: String, required: true, unique: true, index: true },
    orderNo: { type: String, required: true, unique: true, index: true },
    status: { type: String, default: "Issued", index: true },
    invoiceDate: { type: Date, required: true },
    issuedAt: { type: Date, default: Date.now },
    issuedBy: { type: String },
    /** Full billed snapshot (business, customer, items, totals, payment). Never re-read live data. */
    snapshot: { type: Schema.Types.Mixed, default: {} },
  },
  { collection: "invoices", strict: false, versionKey: false },
);

/** Per-financial-year invoice counters; `_id` is the year key (e.g. "2026-27"). */
export const InvoiceSequenceSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { collection: "invoiceSequences", versionKey: false },
);

export const InvoiceModel = (conn: Connection) => getModel<AnyDoc>(conn, "Invoice", InvoiceSchema);
export const InvoiceSequenceModel = (conn: Connection) =>
  getModel<AnyDoc>(conn, "InvoiceSequence", InvoiceSequenceSchema);
