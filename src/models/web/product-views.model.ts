import { Schema, type Connection, type InferSchemaType } from "mongoose";
import { getModel } from "../_util";

export const ProductViewsSchema = new Schema(
  {
    sku: { type: String, required: true, unique: true },
    views: { type: Number, required: true, default: 100 },
  },
  { collection: "productViews", timestamps: true },
);

export type ProductViewsDoc = InferSchemaType<typeof ProductViewsSchema>;
export const ProductViewsModel = (connection: Connection) =>
  getModel<ProductViewsDoc>(connection, "ProductViews", ProductViewsSchema);
