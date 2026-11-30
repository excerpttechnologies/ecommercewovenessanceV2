// // src\repositories\mongo\barcode-label.repository.ts

// /* eslint-disable @typescript-eslint/no-explicit-any */
// import { Types, type Connection, type FilterQuery, type Model, type PipelineStage } from "mongoose";
// import { toObjectIdOrString } from "@/lib/db";
// import {
//   BARCODE_JOINED,
//   BARCODE_LABEL_FIELDS as B,
//   BARCODE_SEARCH_FIELDS,
//   BUSINESS_FIELDS,
//   ERP_BARCODE_COLLECTIONS,
//   PRODUCT_GROUP_FIELDS,
//   SUPPLIER_FIELDS,
//   mapBarcodeLabel,
// } from "@/lib/erp-mapping";
// import { barcodeImageUrl } from "@/lib/erp-images";
// import { escapeRegex } from "@/lib/utils";
// import { BarcodeLabelModel } from "@/models/erp/barcode-label.model";
// import type { AnyDoc } from "@/models/_util";
// import type { BarcodeFacets, BarcodeListParams, BarcodeProduct, FacetOption, Paginated } from "@/domain/types";
// import type { BarcodeLabelRepository } from "../types";

// const MAX_LIMIT = 96;
// type ErpId = string | Types.ObjectId;

// /**
//  * Sort by the price a shopper pays: offerPrice when it is set and below retailPrice, else retailPrice.
//  * Both may be strings in RetailERP. Labels without a price go last in either direction.
//  */
// function priceSortStages(sort: "price_asc" | "price_desc"): PipelineStage[] {
//   const num = (field: string) => ({ $convert: { input: `$${field}`, to: "double", onError: null, onNull: null } });
//   const retail = num(B.retailPrice);
//   const offer = num(B.offerPrice);
//   const asc = sort === "price_asc";
//   return [
//     {
//       $addFields: {
//         __sortPrice: {
//           $ifNull: [
//             { $cond: [{ $and: [{ $gt: [offer, 0] }, { $lt: [offer, { $ifNull: [retail, Number.MAX_VALUE] }] }] }, offer, retail] },
//             asc ? Number.MAX_VALUE : -1,
//           ],
//         },
//       },
//     },
//     { $sort: { __sortPrice: asc ? 1 : -1, _id: -1 } },
//   ];
// }
// type EcommerceClassification = "weave" | "fabric" | "craft" | "occasion" | "color";

// const ECOMMERCE_CLASSIFICATIONS: Record<EcommerceClassification, { ids: string; text: string; nested: string }> = {
//   weave: { ids: "byWeave", text: "weaveDescription", nested: "weave" },
//   fabric: { ids: "byFabric", text: "fabricDescription", nested: "fabric" },
//   craft: { ids: "byCraft", text: "craftDescription", nested: "work" },
//   occasion: { ids: "byOccasion", text: "occasionDescription", nested: "occasion" },
//   color: { ids: "byColour", text: "colourDescription", nested: "color" },
// };

// function stringValues(value: unknown): string[] {
//   const values = Array.isArray(value) ? value : value == null ? [] : [value];
//   return values.flatMap((item) => {
//     if (typeof item === "string" && item.trim()) return [item.trim()];
//     if (typeof item === "number") return [String(item)];
//     if (item && typeof item === "object" && typeof (item as { toHexString?: unknown }).toHexString === "function") {
//       return [(item as Types.ObjectId).toHexString()];
//     }
//     return [];
//   });
// }

// function ecommerceClassificationValues(product: AnyDoc, field: EcommerceClassification): string[] {
//   const config = ECOMMERCE_CLASSIFICATIONS[field];
//   const attributes = product.attributes && typeof product.attributes === "object"
//     ? product.attributes as Record<string, unknown>
//     : {};
//   return [...new Set([
//     ...stringValues(product[config.ids]),
//     ...stringValues(product[config.text]),
//     ...stringValues(attributes[config.nested]),
//   ])];
// }

// /** Live on the storefront: the ERP's "Is Published" tick alone decides (Is Active / Active Status are not used). */
// function activeEcommerceMatch(productTypes: string[]): Record<string, unknown> {
//   return {
//     productType: { $in: productTypes },
//     isPublished: true,
//   };
// }

// /** Barcodes the ERP product-eccom form saved on the record (`barcode`, plus any extra in `barcodes`). */
// function savedBarcodes(product: AnyDoc): string[] {
//   const values = [product.barcode, ...(Array.isArray(product.barcodes) ? product.barcodes : [])];
//   return [...new Set(values.map((value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "")).filter(Boolean))];
// }

// /** Only the fields the mapper reads leave the database. */
// const PROJECTION: Record<string, 1> = Object.fromEntries(
//   Object.values(B)
//     .filter((p) => p !== "_id")
//     .map((p) => [p, 1]),
// );

// /** $lookup by a hex-string id held in `localField` (the ERP stores these refs as strings). */
// function lookupName(from: string, localField: string, nameField: string, as: string): PipelineStage[] {
//   return [
//     {
//       $lookup: {
//         from,
//         let: { ref: `$${localField}` },
//         pipeline: [
//           { $match: { $expr: { $eq: ["$_id", { $convert: { input: "$$ref", to: "objectId", onError: null, onNull: null } }] } } },
//           { $project: { _id: 0, n: `$${nameField}` } },
//           { $limit: 1 },
//         ],
//         as,
//       },
//     },
//     { $set: { [as]: { $first: `$${as}.n` } } },
//   ];
// }

// const JOIN_STAGES: PipelineStage[] = [
//   ...lookupName(ERP_BARCODE_COLLECTIONS.productGroups, B.groupId, PRODUCT_GROUP_FIELDS.name, BARCODE_JOINED.groupName),
//   ...lookupName(ERP_BARCODE_COLLECTIONS.businesses, B.businessId, BUSINESS_FIELDS.name, BARCODE_JOINED.businessName),
//   {
//     $lookup: {
//       from: ERP_BARCODE_COLLECTIONS.suppliers,
//       let: {
//         ref: `$${B.supplierId}`,
//         objectIdRef: { $convert: { input: `$${B.supplierId}`, to: "objectId", onError: null, onNull: null } },
//       },
//       pipeline: [
//         {
//           $match: {
//             $expr: {
//               $or: [
//                 { $eq: ["$_id", "$$objectIdRef"] },
//                 { $eq: [`$${SUPPLIER_FIELDS.code}`, "$$ref"] },
//               ],
//             },
//           },
//         },
//         {
//           $project: {
//             _id: 0,
//             code: `$${SUPPLIER_FIELDS.code}`,
//             name: { $ifNull: [`$${SUPPLIER_FIELDS.name}`, `$${SUPPLIER_FIELDS.alternateName}`] },
//           },
//         },
//         { $limit: 1 },
//       ],
//       as: "_supplier",
//     },
//   },
//   {
//     $set: {
//       [BARCODE_JOINED.supplierCode]: {
//         $ifNull: [
//           { $first: "$_supplier.code" },
//           {
//             $cond: [
//               { $regexMatch: { input: { $ifNull: [{ $toString: `$${B.supplierId}` }, ""] }, regex: /^[a-f0-9]{24}$/i } },
//               null,
//               `$${B.supplierId}`,
//             ],
//           },
//         ],
//       },
//       [BARCODE_JOINED.supplierName]: { $first: "$_supplier.name" },
//     },
//   },
// ];

// export class MongoBarcodeLabelRepository implements BarcodeLabelRepository {
//   constructor(private readonly conn: () => Promise<Connection>) {}

//   private async M() {
//     return BarcodeLabelModel(await this.conn());
//   }

//   private async classificationNames(connection: Connection, products: AnyDoc[]) {
//     const ids = [...new Set(Object.keys(ECOMMERCE_CLASSIFICATIONS).flatMap((field) =>
//       products.flatMap((product) => ecommerceClassificationValues(product, field as EcommerceClassification)),
//     ))];
//     const objectIds = ids.filter(Types.ObjectId.isValid).map((id) => new Types.ObjectId(id));
//     if (!objectIds.length) return new Map<string, string>();
//     const options = await connection.db!.collection<{ _id: ErpId; name?: unknown }>(ERP_BARCODE_COLLECTIONS.productClassificationOptions)
//       .find({ _id: { $in: objectIds } }, { projection: { _id: 1, name: 1 } })
//       .toArray();
//     return new Map(options.flatMap((option) =>
//       typeof option.name === "string" && option.name.trim()
//         ? [[String(option._id), option.name.trim()] as const]
//         : [],
//     ));
//   }

//   private match(params: BarcodeListParams): FilterQuery<AnyDoc> {
//     const and: FilterQuery<AnyDoc>[] = [];
//     if (params.labelIds?.length) and.push({ _id: { $in: params.labelIds.map(toObjectIdOrString) } });
//     if (params.barcodes?.length) and.push({ [B.barcode]: { $in: params.barcodes } });
//     if (params.excludedBarcodes?.length) and.push({ [B.barcode]: { $nin: params.excludedBarcodes } });
//     if (params.inStockStatusOnly) and.push({ [B.status]: "IN_STOCK" });
//     if (params.availableOnly) {
//       const qty = {
//         $ifNull: [
//           { $convert: { input: `$${B.qty}`, to: "double", onError: null, onNull: null } },
//           { $convert: { input: `$${B.qtyText}`, to: "double", onError: null, onNull: null } },
//         ],
//       };
//       and.push({ [B.status]: "IN_STOCK" });
//       and.push({ $expr: { $or: [{ $eq: [qty, null] }, { $gt: [qty, 0] }] } });
//     }
//     if (params.seriesPrefix?.trim()) {
//       and.push({
//         [B.barcode]: new RegExp(`^${escapeRegex(params.seriesPrefix.trim())}`, "i"),
//       });
//     }
//     if (params.status) and.push({ [B.status]: params.status });
//     if (params.group) and.push({ [B.groupId]: params.group });
//     if (params.business) and.push({ [B.businessId]: params.business });
//     const scopes = [
//       ...(params.groupIds?.length ? [{ [B.groupId]: { $in: params.groupIds } }] : []),
//       ...(params.businessIds?.length ? [{ [B.businessId]: { $in: params.businessIds } }] : []),
//     ];
//     if (scopes.length) and.push({ $or: scopes });
//     if (params.uomType) and.push({ [B.uomType]: params.uomType });
//     if (params.q?.trim()) {
//       const rx = new RegExp(escapeRegex(params.q.trim()), "i");
//       and.push({ $or: BARCODE_SEARCH_FIELDS.map((f) => ({ [f]: rx })) });
//     }
//     if (!and.length) return {};
//     return and.length === 1 ? and[0] : { $and: and };
//   }

//   /** Raw docs -> domain rows. A record that cannot be mapped is logged and skipped, never fatal. */
//   private hydrate(docs: AnyDoc[]): { items: BarcodeProduct[]; skipped: number } {
//     let skipped = 0;
//     const rows = docs.map((raw) => {
//       try {
//         const product = mapBarcodeLabel(raw);
//         const image = barcodeImageUrl(product.barcode);
//         return image ? { ...product, image } : product;
//       } catch (e) {
//         skipped++;
//         console.warn(`[barcodeLabel] skipped record ${String(raw?._id)}: ${(e as Error).message}`);
//         return null;
//       }
//     });
//     return { items: rows.filter((r): r is BarcodeProduct => r !== null), skipped };
//   }

//   async list(params: BarcodeListParams): Promise<Paginated<BarcodeProduct> & { skipped: number }> {
//     const page = Math.max(1, params.page ?? 1);
//     const limit = Math.min(MAX_LIMIT, Math.max(1, params.limit ?? 40));
//     const match = this.match(params);
//     const M = await this.M();
//     const [docs, total] = await Promise.all([
//       M.aggregate<AnyDoc>([
//         { $match: match },
//         // newest first by default; _id is unique + indexed, so paging is stable
//         ...(params.sort === "price_asc" || params.sort === "price_desc" ? priceSortStages(params.sort) : [{ $sort: { _id: -1 as const } }]),
//         { $skip: (page - 1) * limit },
//         { $limit: limit },
//         { $project: PROJECTION },
//         ...JOIN_STAGES,
//       ]),
//       Object.keys(match).length ? M.countDocuments(match) : M.estimatedDocumentCount(),
//     ]);
//     const [{ items, skipped }, shared] = await Promise.all([
//       Promise.resolve(this.hydrate(docs)),
//       this.labelsPerBarcode(M, docs),
//     ]);
//     for (const p of items) {
//       const n = shared.get(p.barcode);
//       if (n && n > 1) p.barcodeLabelCount = n;
//     }
//     return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), skipped };
//   }

//   async getLabelIdsForItemGroups(groupIds: string[]): Promise<string[]> {
//     if (!groupIds.length) return [];
//     const connection = await this.conn();
//     const rows = await connection.db!.collection("items").aggregate<{ _id: string }>([
//       { $match: { group: { $in: groupIds.map(toObjectIdOrString) }, "barcodeManagement.sourceBarcodeLabel": { $type: "objectId" } } },
//       { $group: { _id: "$barcodeManagement.sourceBarcodeLabel" } },
//       { $lookup: { from: ERP_BARCODE_COLLECTIONS.labels, localField: "_id", foreignField: "_id", as: "label" } },
//       { $match: { "label.0": { $exists: true } } },
//       { $project: { _id: { $toString: "$_id" } } },
//     ]).toArray();
//     return rows.map((row) => row._id);
//   }

//   async getLabelIdsForProductTypes(
//     productTypes: string[],
//     subgroupId?: string,
//     query?: string,
//     classifications: Partial<Record<EcommerceClassification, string>> = {},
//   ): Promise<string[]> {
//     if (!productTypes.length) return [];
//     const connection = await this.conn();
//     const ecommMatch = activeEcommerceMatch(productTypes);
//     if (query?.trim()) {
//       const search = new RegExp(escapeRegex(query.trim()), "i");
//       ecommMatch.$and = [{ $or: ["ecommItemCode", "itemCode"].map((field) => ({ [field]: search })) }];
//     }
//     const selectedClassifications = Object.entries(classifications)
//       .filter((entry): entry is [EcommerceClassification, string] => Boolean(entry[1]?.trim()));
//     const classificationProjection = selectedClassifications.length
//       ? {
//           byWeave: 1,
//           byFabric: 1,
//           byCraft: 1,
//           byOccasion: 1,
//           byColour: 1,
//           weaveDescription: 1,
//           fabricDescription: 1,
//           craftDescription: 1,
//           occasionDescription: 1,
//           colourDescription: 1,
//           attributes: 1,
//         }
//       : {};
//     let ecommerceProducts = await connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
//       .find(
//         ecommMatch,
//         {
//           projection: {
//             itemId: 1,
//             businessId: 1,
//             erpDocumentId: 1,
//             barcode: 1,
//             barcodes: 1,
//             ...classificationProjection,
//             _id: 0,
//           },
//         },
//       )
//       .toArray();
//     if (selectedClassifications.length) {
//       const names = await this.classificationNames(connection, ecommerceProducts);
//       ecommerceProducts = ecommerceProducts.filter((product) =>
//         selectedClassifications.every(([field, selected]) => {
//           const expected = selected.trim().toLocaleLowerCase();
//           return ecommerceClassificationValues(product, field).some((value) =>
//             (names.get(value) ?? value).toLocaleLowerCase() === expected,
//           );
//         }),
//       );
//     }
//     // The storefront shows exactly what the ecommerceproduct records point at: the barcodes saved on
//     // them (or a directly linked label). A record with neither shows nothing - never every label of its item.
//     const directLabelIds = new Set<string>();
//     const barcodeReferences: { codes: string[]; businessId?: string; itemId?: string }[] = [];
//     for (const product of ecommerceProducts) {
//       if (product.erpDocumentId != null) directLabelIds.add(String(product.erpDocumentId));
//       const codes = savedBarcodes(product);
//       if (!codes.length) continue;
//       barcodeReferences.push({
//         codes,
//         businessId: product.businessId == null ? undefined : String(product.businessId),
//         itemId: product.itemId == null ? undefined : String(product.itemId),
//       });
//     }
//     if (!directLabelIds.size && !barcodeReferences.length) return [];
//     if (subgroupId && barcodeReferences.length) {
//       const itemIds = [...new Set(barcodeReferences.flatMap((reference) => (reference.itemId ? [reference.itemId] : [])))]
//         .flatMap((itemId) => [itemId, toObjectIdOrString(itemId)]);
//       const items = await connection.db!.collection<{ _id: ErpId }>("items")
//         .find(
//           { _id: { $in: itemIds }, subgroup: { $in: [subgroupId, toObjectIdOrString(subgroupId)] } },
//           { projection: { _id: 1 } },
//         )
//         .toArray();
//       const matchingItemIds = new Set(items.map((item) => String(item._id)));
//       for (let i = barcodeReferences.length - 1; i >= 0; i--) {
//         const itemId = barcodeReferences[i].itemId;
//         if (!itemId || !matchingItemIds.has(itemId)) barcodeReferences.splice(i, 1);
//       }
//     }
//     // ERP ids may be stored as strings or ObjectIds, so both forms are matched.
//     const directFilter: Record<string, unknown> = {
//       $or: [{ _id: { $in: [...directLabelIds].flatMap((id) => [id, toObjectIdOrString(id)]) } }],
//     };
//     const [directLabels, barcodeLabelIds] = await Promise.all([
//       directLabelIds.size
//         ? connection.db!.collection(ERP_BARCODE_COLLECTIONS.labels).find(directFilter, { projection: { _id: 1 } }).toArray()
//         : Promise.resolve([]),
//       this.labelIdsForSavedBarcodes(connection, barcodeReferences),
//     ]);
//     return [...new Set([...directLabels.map((label) => String(label._id)), ...barcodeLabelIds])];
//   }

//   /**
//    * Labels for barcodes saved on e-commerce products. Barcode numbers repeat across businesses, so a
//    * label in the product's own business (original or current) wins; when that business has none, the
//    * other labels carrying the barcode are used (the ERP form accepts those too).
//    */
//   private async labelIdsForSavedBarcodes(
//     connection: Connection,
//     references: { codes: string[]; businessId?: string }[],
//   ): Promise<string[]> {
//     const codes = [...new Set(references.flatMap((reference) => reference.codes))];
//     if (!codes.length) return [];
//     // A barcode typed into the ERP form may differ in case ("8a1935" for 8A1935): match case-insensitively,
//     // through exact variants so the barcode index is still used.
//     const variants = [...new Set(codes.flatMap((code) => [code, code.toUpperCase(), code.toLowerCase()]))];
//     const labels = await connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.labels)
//       .find(
//         { [B.barcode]: { $in: variants } },
//         { projection: { _id: 1, [B.barcode]: 1, [B.businessId]: 1, currentBusinessId: 1 } },
//       )
//       .toArray();
//     const byCode = new Map<string, AnyDoc[]>();
//     for (const label of labels) {
//       const code = String(label[B.barcode] ?? "").toUpperCase();
//       byCode.set(code, [...(byCode.get(code) ?? []), label]);
//     }
//     const ids = new Set<string>();
//     for (const { codes: productCodes, businessId } of references) {
//       for (const code of productCodes) {
//         const candidates = byCode.get(code.toUpperCase()) ?? [];
//         const own = businessId
//           ? candidates.filter((label) => String(label[B.businessId] ?? "") === businessId || String(label.currentBusinessId ?? "") === businessId)
//           : [];
//         for (const label of own.length ? own : candidates) ids.add(String(label._id));
//       }
//     }
//     return [...ids];
//   }

//   async getProductTypeClassifications(
//     productTypes: string[],
//   ): Promise<Partial<Record<EcommerceClassification, FacetOption[]>>> {
//     if (!productTypes.length) return {};
//     const connection = await this.conn();
//     const products = await connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
//       .find(
//         activeEcommerceMatch(productTypes),
//         {
//           projection: {
//             byWeave: 1,
//             byFabric: 1,
//             byCraft: 1,
//             byOccasion: 1,
//             byColour: 1,
//             weaveDescription: 1,
//             fabricDescription: 1,
//             craftDescription: 1,
//             occasionDescription: 1,
//             colourDescription: 1,
//             attributes: 1,
//             _id: 0,
//           },
//         },
//       )
//       .toArray();
//     const names = await this.classificationNames(connection, products);
//     const facets: Partial<Record<EcommerceClassification, FacetOption[]>> = {};
//     for (const field of Object.keys(ECOMMERCE_CLASSIFICATIONS) as EcommerceClassification[]) {
//       const counts = new Map<string, number>();
//       for (const product of products) {
//         const values = new Set(ecommerceClassificationValues(product, field).map((value) => names.get(value) ?? value));
//         for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
//       }
//       facets[field] = [...counts]
//         .map(([value, count]) => ({ value, label: value, count }))
//         .sort((a, b) => a.label.localeCompare(b.label));
//     }
//     return facets;
//   }

//   async getProductTypeSubgroups(productTypes: string[]): Promise<FacetOption[]> {
//     if (!productTypes.length) return [];
//     const connection = await this.conn();
//     const ecommerceProducts = await connection.db!.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
//       .find(
//         activeEcommerceMatch(productTypes),
//         { projection: { itemId: 1, businessId: 1, _id: 0 } },
//       )
//       .toArray();
//     const itemIds = [...new Set(ecommerceProducts.flatMap((product) => product.itemId == null ? [] : [String(product.itemId)]))]
//       .flatMap((itemId) => [itemId, toObjectIdOrString(itemId)]);
//     if (!itemIds.length) return [];
//     const items = await connection.db!.collection<{ _id: ErpId; subgroup?: unknown }>("items")
//       .find({ _id: { $in: itemIds }, subgroup: { $nin: [null, ""] } }, { projection: { _id: 1, subgroup: 1 } })
//       .toArray();
//     const counts = new Map<string, number>();
//     for (const item of items) {
//       if (item.subgroup == null) continue;
//       const subgroupId = String(item.subgroup);
//       counts.set(subgroupId, (counts.get(subgroupId) ?? 0) + 1);
//     }
//     if (!counts.size) return [];
//     const subgroupIds = [...counts.keys()].flatMap((id) => [id, toObjectIdOrString(id)]);
//     const subgroups = await connection.db!.collection<{ _id: ErpId; name?: unknown; subgroupName?: unknown }>("subgroups")
//       .find({ _id: { $in: subgroupIds } }, { projection: { _id: 1, name: 1, subgroupName: 1 } })
//       .toArray();
//     const names = new Map(subgroups.map((subgroup) => [
//       String(subgroup._id),
//       typeof subgroup.name === "string" && subgroup.name.trim()
//         ? subgroup.name.trim()
//         : typeof subgroup.subgroupName === "string" && subgroup.subgroupName.trim()
//           ? subgroup.subgroupName.trim()
//           : String(subgroup._id),
//     ]));
//     return [...counts].map(([value, count]) => ({ value, label: names.get(value) ?? value, count }))
//       .sort((a, b) => a.label.localeCompare(b.label));
//   }

//   /**
//    * Barcodes are not unique: 234 appear on several labels, sometimes for different products
//    * (no unique index, even per business). One indexed query per page counts them so the UI
//    * can say that web settings keyed by barcode are shared.
//    */
//   private async labelsPerBarcode(M: Model<AnyDoc>, docs: AnyDoc[]): Promise<Map<string, number>> {
//     const barcodes = Array.from(new Set(docs.map((d) => d[B.barcode]).filter((b): b is string => typeof b === "string" && b !== "")));
//     if (!barcodes.length) return new Map();
//     const rows = await M.aggregate<{ _id: string; n: number }>([{ $match: { [B.barcode]: { $in: barcodes } } }, { $group: { _id: `$${B.barcode}`, n: { $sum: 1 } } }]);
//     return new Map(rows.map((r) => [r._id, r.n]));
//   }

//   async facets(params: BarcodeListParams = {}): Promise<BarcodeFacets> {
//     const M = await this.M();
//     const match = this.match(params);
//     const countBy = (field: string): PipelineStage.FacetPipelineStage[] => [
//       { $group: { _id: `$${field}`, count: { $sum: 1 } } },
//       { $match: { _id: { $nin: [null, ""] } } },
//     ];
//     const [res] = await M.aggregate<any>([
//       ...(Object.keys(match).length ? [{ $match: match }] : []),
//       {
//         $facet: {
//           status: [...countBy(B.status), { $sort: { count: -1 } }],
//           uomType: [...countBy(B.uomType), { $sort: { count: -1 } }],
//           // productgroup is per business and names repeat ("SAREES" exists in several), so the owning business is fetched too.
//           group: [
//             ...countBy(B.groupId),
//             {
//               $lookup: {
//                 from: ERP_BARCODE_COLLECTIONS.productGroups,
//                 let: { ref: "$_id" },
//                 pipeline: [
//                   { $match: { $expr: { $eq: ["$_id", { $convert: { input: "$$ref", to: "objectId", onError: null, onNull: null } }] } } },
//                   { $project: { _id: 0, n: `$${PRODUCT_GROUP_FIELDS.name}`, b: `$${PRODUCT_GROUP_FIELDS.businessId}` } },
//                   { $limit: 1 },
//                 ],
//                 as: "pg",
//               },
//             },
//             { $set: { pg: { $first: "$pg" } } },
//             { $lookup: { from: ERP_BARCODE_COLLECTIONS.businesses, localField: "pg.b", foreignField: "_id", as: "biz" } },
//             { $project: { count: 1, label: "$pg.n", business: { $first: `$biz.${BUSINESS_FIELDS.name}` } } },
//           ],
//           business: [...countBy(B.businessId), ...(lookupName(ERP_BARCODE_COLLECTIONS.businesses, "_id", BUSINESS_FIELDS.name, "label") as PipelineStage.FacetPipelineStage[])],
//           total: [{ $count: "n" }],
//         },
//       },
//     ]);
//     type Row = { _id: unknown; count: number; label?: string; business?: string };
//     const opt = (r: Row, label?: string): FacetOption => ({ value: String(r._id), label: label ?? String(r._id), count: r.count });
//     const byLabel = (a: FacetOption, b: FacetOption) => a.label.localeCompare(b.label);
//     // Group ids with no productgroup document (import leftovers like "pc-86") cannot be named, so they are not offered.
//     const groups: Row[] = (res?.group ?? []).filter((r: Row) => r.label);
//     const nameUses = new Map<string, number>();
//     for (const r of groups) nameUses.set(r.label!, (nameUses.get(r.label!) ?? 0) + 1);
//     return {
//       status: (res?.status ?? []).map((r: Row) => opt(r)),
//       uomType: (res?.uomType ?? []).map((r: Row) => opt(r)),
//       group: groups.map((r) => opt(r, nameUses.get(r.label!)! > 1 ? `${r.label} · ${r.business ?? "unlisted business"}` : r.label)).sort(byLabel),
//       business: (res?.business ?? []).map((r: Row) => opt(r, r.label ?? `Unlisted business ·${String(r._id).slice(-6)}`)).sort(byLabel),
//       total: res?.total?.[0]?.n ?? 0,
//     };
//   }

//   async getByBarcode(barcode: string): Promise<BarcodeProduct | null> {
//     const M = await this.M();
//     const doc = await M.findOne({ [B.barcode]: barcode }, PROJECTION).sort({ _id: -1 }).lean<AnyDoc>();
//     if (!doc) return null;
//     try {
//       return mapBarcodeLabel(doc);
//     } catch {
//       return null;
//     }
//   }

//   async getByBarcodes(barcodes: string[]): Promise<BarcodeProduct[]> {
//     const uniqueBarcodes = Array.from(new Set(barcodes.filter(Boolean)));
//     if (!uniqueBarcodes.length) return [];
//     const M = await this.M();
//     const docs = await M.aggregate<AnyDoc>([
//       { $match: { [B.barcode]: { $in: uniqueBarcodes } } },
//       { $sort: { _id: -1 } },
//       { $project: PROJECTION },
//       ...JOIN_STAGES,
//     ]);
//     const { items } = this.hydrate(docs);
//     const byBarcode = new Map<string, BarcodeProduct>();
//     for (const item of items) if (!byBarcode.has(item.barcode)) byBarcode.set(item.barcode, item);
//     return uniqueBarcodes.flatMap((barcode) => {
//       const item = byBarcode.get(barcode);
//       return item ? [item] : [];
//     });
//   }
// }

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

// src\repositories\mongo\barcode-label.repository.ts

/* eslint-disable @typescript-eslint/no-explicit-any */
import { Types, type Connection, type FilterQuery, type Model, type PipelineStage } from "mongoose";
import { toObjectIdOrString } from "@/lib/db";
import {
  BARCODE_JOINED,
  BARCODE_LABEL_FIELDS as B,
  BARCODE_SEARCH_FIELDS,
  BUSINESS_FIELDS,
  ERP_BARCODE_COLLECTIONS,
  ERP_BEST_BUY_PRODUCT_TYPE,
  ERP_CUSTOM_FILTER_VALUES_COLLECTION,
  ERP_NEW_ARRIVAL_PRODUCT_TYPE,
  PRODUCT_GROUP_FIELDS,
  SUPPLIER_FIELDS,
  mapBarcodeLabel,
  toImages,
} from "@/lib/erp-mapping";
import { barcodeImageUrl, mapLimit, resolveRecordImage } from "@/lib/erp-images";
import { env } from "@/lib/env";
import { isNewArrivalSeriesCode, NEW_ARRIVAL_SERIES_REGEX } from "@/lib/new-arrivals";
import { escapeRegex } from "@/lib/utils";
import { classificationLabel, loadClassificationNames } from "@/lib/erp-classification-names";
import { BarcodeLabelModel } from "@/models/erp/barcode-label.model";
import type { AnyDoc } from "@/models/_util";
import type { BarcodeDynamicFilterConfig, BarcodeFacets, BarcodeListParams, BarcodeProduct, BarcodeSort, FacetOption, Paginated } from "@/domain/types";
import type { BarcodeLabelRepository } from "../types";

const MAX_LIMIT = 96;
type ErpId = string | Types.ObjectId;

/**
 * Sort by the price a shopper pays: offerPrice when it is set and below retailPrice, else retailPrice.
 * Both may be strings in RetailERP. Labels without a price go last in either direction.
 */
function priceSortStages(sort: "price_asc" | "price_desc"): PipelineStage[] {
  const num = (field: string) => ({ $convert: { input: `$${field}`, to: "double", onError: null, onNull: null } });
  const retail = num(B.retailPrice);
  const offer = num(B.offerPrice);
  const asc = sort === "price_asc";
  return [
    {
      $addFields: {
        __sortPrice: {
          $ifNull: [
            { $cond: [{ $and: [{ $gt: [offer, 0] }, { $lt: [offer, { $ifNull: [retail, Number.MAX_VALUE] }] }] }, offer, retail] },
            asc ? Number.MAX_VALUE : -1,
          ],
        },
      },
    },
    { $sort: { __sortPrice: asc ? 1 : -1, _id: -1 } },
  ];
}
type EcommerceClassification = "weave" | "fabric" | "craft" | "occasion" | "color";

const ECOMMERCE_CLASSIFICATIONS: Record<EcommerceClassification, { ids: string; text: string; nested: string }> = {
  weave: { ids: "byWeave", text: "weaveDescription", nested: "weave" },
  fabric: { ids: "byFabric", text: "fabricDescription", nested: "fabric" },
  craft: { ids: "byCraft", text: "craftDescription", nested: "work" },
  occasion: { ids: "byOccasion", text: "occasionDescription", nested: "occasion" },
  color: { ids: "byColour", text: "colourDescription", nested: "color" },
};

function stringValues(value: unknown): string[] {
  const values = Array.isArray(value) ? value : value == null ? [] : [value];
  return values.flatMap((item) => {
    if (typeof item === "string" && item.trim()) return [item.trim()];
    if (typeof item === "number") return [String(item)];
    if (item && typeof item === "object" && typeof (item as { toHexString?: unknown }).toHexString === "function") {
      return [(item as Types.ObjectId).toHexString()];
    }
    return [];
  });
}

function ecommerceClassificationValues(product: AnyDoc, field: EcommerceClassification): string[] {
  const config = ECOMMERCE_CLASSIFICATIONS[field];
  const attributes = product.attributes && typeof product.attributes === "object"
    ? product.attributes as Record<string, unknown>
    : {};
  return [...new Set([
    ...stringValues(product[config.ids]),
    ...stringValues(product[config.text]),
    ...stringValues(attributes[config.nested]),
  ])];
}

function isSafeEcommerceField(field: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_.]*$/.test(field) && field.split(".").every((part) => !part.startsWith("$"));
}

function ecommerceFieldValues(product: AnyDoc, field: string): string[] {
  const value = field.split(".").reduce<unknown>((current, part) =>
    current && typeof current === "object" ? (current as Record<string, unknown>)[part] : undefined,
  product);
  return stringValues(value);
}

function customFilterCollections(filter: BarcodeDynamicFilterConfig): string[] {
  const configured = filter.collection?.trim();
  const derived = filter.field.split(".").pop()?.replace(/[^a-z0-9]/gi, "").toLowerCase();
  // Custom ERP filters (byFabrics, byDesign, ...) keep their values in ecommercefiltervalues.
  // productclassificationoption remains the fallback for databases that predate that collection.
  return [...new Set([configured, ERP_CUSTOM_FILTER_VALUES_COLLECTION, derived, "productclassificationoption"].filter((value): value is string =>
    Boolean(value && /^[a-z0-9_-]+$/i.test(value)),
  ))];
}

/**
 * The last `hours` hours as a match condition. `createdAt` may be stored as a Date or an ISO string
 * (ISO strings compare lexicographically), so both forms are offered and the window is recomputed on
 * every request — products drop out of a time-limited section as soon as they age past it.
 */
/** Listing order: price sorts use the shopper price, newest is the default. */
function sortStages(sort?: BarcodeSort): PipelineStage[] {
  if (sort === "price_asc" || sort === "price_desc") return priceSortStages(sort);
  if (sort === "oldest") return [{ $sort: { _id: 1 as const } }];
  // "featured", "newest", or default
  return [{ $sort: { _id: -1 as const } }];
}

/**
 * ERP lifecycle statuses that may appear on the storefront. EcommerceProduct.status is
 * 'draft' | 'active' | 'archived' (the ERP labels it "Active Status"); case variants are
 * tolerated because older records were written by hand.
 */
const ECOMMERCE_ACTIVE_STATUSES = ["active", "Active", "ACTIVE"];

/**
 * The single storefront eligibility rule for ecommerceproduct records — it mirrors the
 * ERP's own public API (wovenessenceV2 app/api/v1/storefront/products):
 *   status === 'active'  AND  isPublished === true
 * `isActive` is intentionally NOT part of the rule: the ERP writes a stray `false` on
 * every ecommerceproduct record and its own storefront API ignores the field, so
 * filtering on it would hide the entire catalogue.
 */
function ecommerceEligibilityMatch(): Record<string, unknown> {
  return {
    status: { $in: ECOMMERCE_ACTIVE_STATUSES },
    isPublished: true,
  };
}

/**
 * Live on the storefront: products must be Active AND Published in the ERP
 * (see ecommerceEligibilityMatch), plus the group/product-type restriction.
 */
function activeEcommerceMatch(productTypes: string[]): Record<string, unknown> {
  const baseFilter = ecommerceEligibilityMatch();

  // the Best Buy section: published+active products with the ERP's Best Buy tick, any product type
  if (productTypes.includes(ERP_BEST_BUY_PRODUCT_TYPE)) {
    return { isBestBuy: true, ...baseFilter };
  }

  // the New Arrivals section: published+active products in series 11A2 and subsequent series, any product type
  if (productTypes.includes(ERP_NEW_ARRIVAL_PRODUCT_TYPE)) {
    return {
      ...baseFilter,
      $or: [
        { publishedBarcodes: NEW_ARRIVAL_SERIES_REGEX },
        { barcode: NEW_ARRIVAL_SERIES_REGEX },
        { barcodes: NEW_ARRIVAL_SERIES_REGEX },
        { erpDocumentId: { $ne: null } },
      ],
    };
  }

  // Regular collections: product type + active + published
  return {
    productType: { $in: productTypes },
    ...baseFilter,
  };
}

function scopeToBusiness(match: Record<string, unknown>, businessId?: string): Record<string, unknown> {
  if (businessId) {
    match.businessId = { $in: [businessId, toObjectIdOrString(businessId)] };
  }
  return match;
}

/** Barcodes the ERP product-eccom form published on the record. `publishedBarcodes`
 *  is authoritative when present (the ERP's per-barcode "Show in E-commerce" list,
 *  possibly empty); legacy rows without it fall back to `barcode` + `barcodes`. */
function savedBarcodes(product: AnyDoc): string[] {
  const clean = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
  if (Array.isArray(product.publishedBarcodes)) {
    return [...new Set(product.publishedBarcodes.map(clean).filter(Boolean))];
  }
  const values = [product.barcode, ...(Array.isArray(product.barcodes) ? product.barcodes : [])];
  return [...new Set(values.map(clean).filter(Boolean))];
}

/** Only the fields the mapper reads leave the database. */
const PROJECTION: Record<string, 1> = Object.fromEntries(
  Object.values(B)
    .filter((p) => p !== "_id")
    .map((p) => [p, 1]),
);

// Include the 'image' field for product photos (may contain /api/files/ or /images/ paths)
PROJECTION.image = 1;

/** $lookup by a hex-string id held in `localField` (the ERP stores these refs as strings). */
function lookupName(from: string, localField: string, nameField: string, as: string): PipelineStage[] {
  return [
    {
      $lookup: {
        from,
        let: { ref: `$${localField}` },
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", { $convert: { input: "$$ref", to: "objectId", onError: null, onNull: null } }] } } },
          { $project: { _id: 0, n: `$${nameField}` } },
          { $limit: 1 },
        ],
        as,
      },
    },
    { $set: { [as]: { $first: `$${as}.n` } } },
  ];
}

const JOIN_STAGES: PipelineStage[] = [
  ...lookupName(ERP_BARCODE_COLLECTIONS.productGroups, B.groupId, PRODUCT_GROUP_FIELDS.name, BARCODE_JOINED.groupName),
  ...lookupName(ERP_BARCODE_COLLECTIONS.businesses, B.businessId, BUSINESS_FIELDS.name, BARCODE_JOINED.businessName),
  {
    $lookup: {
      from: ERP_BARCODE_COLLECTIONS.suppliers,
      let: {
        ref: `$${B.supplierId}`,
        objectIdRef: { $convert: { input: `$${B.supplierId}`, to: "objectId", onError: null, onNull: null } },
      },
      pipeline: [
        {
          $match: {
            $expr: {
              $or: [
                { $eq: ["$_id", "$$objectIdRef"] },
                { $eq: [`$${SUPPLIER_FIELDS.code}`, "$$ref"] },
              ],
            },
          },
        },
        {
          $project: {
            _id: 0,
            code: `$${SUPPLIER_FIELDS.code}`,
            name: { $ifNull: [`$${SUPPLIER_FIELDS.name}`, `$${SUPPLIER_FIELDS.alternateName}`] },
          },
        },
        { $limit: 1 },
      ],
      as: "_supplier",
    },
  },
  {
    $set: {
      [BARCODE_JOINED.supplierCode]: {
        $ifNull: [
          { $first: "$_supplier.code" },
          {
            $cond: [
              { $regexMatch: { input: { $ifNull: [{ $toString: `$${B.supplierId}` }, ""] }, regex: /^[a-f0-9]{24}$/i } },
              null,
              `$${B.supplierId}`,
            ],
          },
        ],
      },
      [BARCODE_JOINED.supplierName]: { $first: "$_supplier.name" },
    },
  },
];

/** Shared filter builder for list(), count() and their tests. */
export function buildBarcodeMatch(params: BarcodeListParams): FilterQuery<AnyDoc> {
  const and: FilterQuery<AnyDoc>[] = [];
  if (params.labelIds?.length) and.push({ _id: { $in: params.labelIds.map(toObjectIdOrString) } });
  if (params.barcodes?.length) and.push({ [B.barcode]: { $in: params.barcodes } });
  if (params.excludedBarcodes?.length) and.push({ [B.barcode]: { $nin: params.excludedBarcodes } });
  if (params.inStockStatusOnly) and.push({ [B.status]: "IN_STOCK" });
  if (params.availableOnly) {
    and.push({ [B.status]: "IN_STOCK" });
    and.push({
      $or: [
        { qtyNum: { $gt: 0 } },
        { [B.qty]: { $gt: 0 } },
        { [B.qty]: { $ne: "0" } },
      ],
    });
  }
  if (params.minFabricLength != null) {
    const qty = {
      $ifNull: [
        { $convert: { input: `$${B.qty}`, to: "double", onError: null, onNull: null } },
        { $convert: { input: `$${B.qtyText}`, to: "double", onError: null, onNull: null } },
      ],
    };
    and.push({ $expr: { $gt: [qty, params.minFabricLength] } });
  }
  if (params.seriesPrefix?.trim()) {
    and.push({
      [B.barcode]: new RegExp(`^${escapeRegex(params.seriesPrefix.trim())}`, "i"),
    });
  }
  if (params.status) and.push({ [B.status]: params.status });
  if (params.group) and.push({ [B.groupId]: params.group });
  if (params.business) and.push({ [B.businessId]: params.business });
  const scopes = [
    ...(params.groupIds?.length ? [{ [B.groupId]: { $in: params.groupIds } }] : []),
    ...(params.businessIds?.length ? [{ [B.businessId]: { $in: params.businessIds } }] : []),
  ];
  if (scopes.length) and.push({ $or: scopes });
  if (params.uomType) and.push({ [B.uomType]: params.uomType });
  // NEW (price filter): keeps labels whose shopper price is within priceMin..priceMax.
  // Shopper price = offerPrice when it is set and below retailPrice, else retailPrice (same rule as the price sort).
  // Labels without a price are left out while a price filter is active.
  if (params.priceMin != null || params.priceMax != null) {
    const num = (field: string) => ({ $convert: { input: `$${field}`, to: "double", onError: null, onNull: null } });
    const retail = num(B.retailPrice);
    const offer = num(B.offerPrice);
    const price = { $cond: [{ $and: [{ $gt: [offer, 0] }, { $lt: [offer, { $ifNull: [retail, Number.MAX_VALUE] }] }] }, offer, retail] };
    const conditions: unknown[] = [{ $ne: [price, null] }];
    if (params.priceMin != null) conditions.push({ $gte: [price, params.priceMin] });
    if (params.priceMax != null) conditions.push({ $lte: [price, params.priceMax] });
    and.push({ $expr: { $and: conditions } });
  }
  if (params.q?.trim()) {
    const rx = new RegExp(escapeRegex(params.q.trim()), "i");
    and.push({ $or: BARCODE_SEARCH_FIELDS.map((f) => ({ [f]: rx })) });
  }
  if (!and.length) return {};
  return and.length === 1 ? and[0] : { $and: and };
}

export class MongoBarcodeLabelRepository implements BarcodeLabelRepository {
  constructor(private readonly conn: () => Promise<Connection>) {}

  private async M() {
    return BarcodeLabelModel(await this.conn());
  }

  private async classificationNames(connection: Connection, products: AnyDoc[]) {
    const ids = [...new Set(Object.keys(ECOMMERCE_CLASSIFICATIONS).flatMap((field) =>
      products.flatMap((product) => ecommerceClassificationValues(product, field as EcommerceClassification)),
    ))];
    // names from the ERP's byweave / byfabric / ... collections (29-10-2026)
    return loadClassificationNames(connection, ids);
  }

  private match(params: BarcodeListParams): FilterQuery<AnyDoc> {
    return buildBarcodeMatch(params);
  }

  /** Count matching labels with the exact filter list() uses. */
  async count(params: BarcodeListParams): Promise<number> {
    const match = this.match(params);
    const M = await this.M();
    return Object.keys(match).length ? M.countDocuments(match) : M.estimatedDocumentCount();
  }

  /** Raw docs -> domain rows. A record that cannot be mapped is logged and skipped, never fatal. */
  private hydrate(docs: AnyDoc[]): { items: BarcodeProduct[]; skipped: number } {
    let skipped = 0;
    const rows = docs.map((raw) => {
      try {
        const product = mapBarcodeLabel(raw);
        // Check all possible image fields in priority order:
        // 1. 'image' field (primary image field)
        // 2. 'imageUrl' field (ERP image URL)
        // 3. 'filePath' field (uploaded file path like /api/files/...)
        // 4. 'images' array (first image from array)
        // 5. Fall back to barcode URL
        const mongoImage = typeof raw.image === "string" ? raw.image.trim() : undefined;
        const mongoImageUrl = typeof raw[B.imageUrl] === "string" ? raw[B.imageUrl].trim() : undefined;
        const mongoFilePath = typeof raw[B.filePath] === "string" ? raw[B.filePath].trim() : undefined;
        const mongoImagesArray = Array.isArray(raw.images) && raw.images.length > 0
          ? (typeof raw.images[0] === "string" ? raw.images[0].trim() : undefined)
          : undefined;

        const image = mongoImage || mongoImageUrl || mongoFilePath || mongoImagesArray || barcodeImageUrl(product.barcode);
        return image ? { ...product, image } : product;
      } catch (e) {
        skipped++;
        console.warn(`[barcodeLabel] skipped record ${String(raw?._id)}: ${(e as Error).message}`);
        return null;
      }
    });
    return { items: rows.filter((r): r is BarcodeProduct => r !== null), skipped };
  }

  /**
   * A category filter carries the productgroup name, not one hard-coded id:
   * the ERP can have two groups whose names differ only by case ("Fabrics"
   * and "FABRICS"). Selecting one must include every alias, otherwise the
   * filtered listing silently drops the other group's products.
   */
  private async resolveCategoryAliases(params: BarcodeListParams): Promise<BarcodeListParams> {
    const raw = params.group?.trim();
    if (!raw) return params;
    try {
      const connection = await this.conn();
      const col = connection.db!.collection(ERP_BARCODE_COLLECTIONS.productGroups);
      const byId = Types.ObjectId.isValid(raw)
        ? await col.findOne({ _id: new Types.ObjectId(raw) })
        : null;
      const name = String(byId?.[PRODUCT_GROUP_FIELDS.name] ?? raw);
      if (!name) return params;
      const aliases = await col
        .find({ [PRODUCT_GROUP_FIELDS.name]: { $regex: `^${escapeRegex(name)}$`, $options: "i" } }, { projection: { _id: 1 } })
        .toArray();
      if (!aliases.length) return params;
      const { group: _group, ...rest } = params;
      return { ...rest, groupIds: [...new Set([...(params.groupIds ?? []), ...aliases.map((a) => String(a._id))])] };
    } catch {
      // A read-only ERP connection must never break the listing; fall back to the raw id.
      return params;
    }
  }

  async list(params: BarcodeListParams): Promise<Paginated<BarcodeProduct> & { skipped: number }> {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(MAX_LIMIT, Math.max(1, params.limit ?? 40));
    const match = this.match(await this.resolveCategoryAliases(params));
    const M = await this.M();
    const [docs, total] = await Promise.all([
      M.aggregate<AnyDoc>([
        { $match: match },
        // newest first by default; _id is unique + indexed, so paging is stable
        ...sortStages(params.sort),
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $project: PROJECTION },
        ...JOIN_STAGES,
      ]),
      Object.keys(match).length ? M.countDocuments(match) : M.estimatedDocumentCount(),
    ]);
    const [{ items: hydratedItems, skipped }, shared] = await Promise.all([
      Promise.resolve(this.hydrate(docs)),
      this.labelsPerBarcode(M, docs),
    ]);
    const docsById = new Map(docs.map((doc) => [String(doc._id), doc]));
    const items = params.resolveImages
      ? await mapLimit(hydratedItems, 8, async (item) => {
          const raw = docsById.get(item.id);
          if (!raw) return item;
          const resolved = await resolveRecordImage(
            [raw.image, raw[B.imageUrl], raw[B.filePath], raw.images].flatMap((value) =>
              toImages(Array.isArray(value) ? value : [value]),
            ),
            {
              base: env.ERP_IMAGE_BASE,
              spacesHosts: env.ERP_IMAGE_SPACES_HOSTS,
              // Session-gated /api/files/… references never load in a browser; the barcode's own
              // public Spaces photo is tried after the stored refs (see barcodeImageCandidates).
              barcode: item.barcode,
              ...(env.DO_SPACES_KEY && env.DO_SPACES_SECRET
                ? { spaces: { accessKeyId: env.DO_SPACES_KEY, secretAccessKey: env.DO_SPACES_SECRET } }
                : {}),
            },
          );
          const rawImages = Array.isArray(raw.images)
            ? (raw.images as unknown[])
                .map((v) => (typeof v === "string" ? v.trim() : ""))
                .filter(Boolean)
            : [];
          const additionalRefs = rawImages.filter(
            (url) => url !== resolved.image && url !== raw[B.imageUrl] && url !== raw[B.filePath],
          );
          const erpAdditionalImages = additionalRefs.length > 0 ? additionalRefs : undefined;
          return {
            ...item,
            ...(resolved.image ? { image: resolved.image } : { image: undefined }),
            ...(resolved.imageIssue ? { imageIssue: resolved.imageIssue } : { imageIssue: undefined }),
            ...(erpAdditionalImages ? { erpAdditionalImages } : {}),
          };
        })
      : hydratedItems;
    for (const p of items) {
      const n = shared.get(p.barcode);
      if (n && n > 1) p.barcodeLabelCount = n;
    }
    return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)), skipped };
  }

  async getLabelIdsForItemGroups(groupIds: string[]): Promise<string[]> {
    if (!groupIds.length) return [];
    const connection = await this.conn();
    const rows = await connection.db!.collection("items").aggregate<{ _id: string }>([
      { $match: { group: { $in: groupIds.map(toObjectIdOrString) }, "barcodeManagement.sourceBarcodeLabel": { $type: "objectId" } } },
      { $group: { _id: "$barcodeManagement.sourceBarcodeLabel" } },
      { $lookup: { from: ERP_BARCODE_COLLECTIONS.labels, localField: "_id", foreignField: "_id", as: "label" } },
      { $match: { "label.0": { $exists: true } } },
      { $project: { _id: { $toString: "$_id" } } },
    ]).toArray();
    return rows.map((row) => row._id);
  }

  /**
   * Resolve eligible (Active + Published) label IDs for add-on category groups
   * (Inskirt, Ready Bits, etc.).
   *
   * Strategy:
   * 1. Query ecommerceproduct for eligible records (ecommerceEligibilityMatch — no
   *    productType restriction because add-on groups have no dedicated ERP product type).
   * 2. For each matching ecommerceproduct, resolve its linked barcode label IDs (same logic as
   *    getLabelIdsForProductTypes: via erpDocumentId direct link or saved barcodes).
   * 3. Intersect with labels that actually belong to one of the requested productgroup IDs.
   *
   * Returns an empty list when nothing eligible backs the group — callers must show an
   * empty collection rather than falling back to unpublished labels.
   */
  async getLabelIdsForProductGroups(groupIds: string[]): Promise<string[]> {
    if (!groupIds.length) return [];
    const connection = await this.conn();

    // Step 1 — find all Active+Published ecommerceproduct records (no productType filter,
    // because add-on categories don't have a dedicated ERP product type).
    const publishedMatch = ecommerceEligibilityMatch();

    let ecommerceProducts: AnyDoc[];
    try {
      ecommerceProducts = await connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
        .find(publishedMatch as unknown as Record<string, unknown>, {
          projection: { itemId: 1, businessId: 1, erpDocumentId: 1, barcode: 1, barcodes: 1, publishedBarcodes: 1, _id: 0 },
        })
        .toArray();
    } catch (err) {
      console.error(`[barcode-groups] ecommerceproduct query failed for groups ${groupIds.join(", ")}: ${String((err as Error)?.message ?? err)}`);
      // Fall back to group-only query so the page doesn't crash
      return [];
    }

    if (!ecommerceProducts.length) {
      // No published ecommerceproduct records at all — return empty; storefront shows nothing
      // rather than showing all unpublished labels.
      return [];
    }

    // Step 2 — resolve published ecommerceproducts → label IDs (direct + barcode refs).
    const directLabelIds = new Set<string>();
    const barcodeReferences: { codes: string[]; businessId?: string }[] = [];
    for (const product of ecommerceProducts) {
      if (product.erpDocumentId != null) directLabelIds.add(String(product.erpDocumentId));
      const codes = savedBarcodes(product);
      if (codes.length) barcodeReferences.push({ codes, businessId: product.businessId == null ? undefined : String(product.businessId) });
    }

    const [directLabels, barcodeLabelIds] = await Promise.all([
      directLabelIds.size
        ? connection.db!.collection(ERP_BARCODE_COLLECTIONS.labels)
            .find(
              { $or: [{ _id: { $in: [...directLabelIds].flatMap((id) => [id, toObjectIdOrString(id)]) } }] } as unknown as Record<string, unknown>,
              { projection: { _id: 1, [B.groupId]: 1 } },
            )
            .toArray()
        : Promise.resolve([]),
      this.labelIdsForSavedBarcodes(connection, barcodeReferences),
    ]);

    // All label IDs that have an Active+Published ecommerceproduct backing them.
    const publishedLabelIds = new Set([
      ...directLabels.map((l) => String(l._id)),
      ...barcodeLabelIds,
    ]);

    if (!publishedLabelIds.size) {
      return [];
    }

    // Step 3 — intersect with the group's own labels so we only return labels that
    // belong to the requested productgroup AND are backed by a published ecommerceproduct.
    const groupObjectIds = groupIds.flatMap((id) => [id, toObjectIdOrString(id)]);
    const groupLabels = await connection.db!.collection(ERP_BARCODE_COLLECTIONS.labels)
      .find(
        { _id: { $in: [...publishedLabelIds].flatMap((id) => [id, toObjectIdOrString(id)]) }, [B.groupId]: { $in: groupObjectIds } } as unknown as Record<string, unknown>,
        { projection: { _id: 1 } },
      )
      .toArray();

    return groupLabels.map((l) => String(l._id));
  }

  async getLabelIdsForProductTypes(
    productTypes: string[],
    subgroupId?: string,
    query?: string,
    classifications: Partial<Record<EcommerceClassification, string | string[]>> = {},
    businessId?: string,
    dynamicFilters: { field: string; value: string | string[] }[] = [],
  ): Promise<string[]> {
    if (!productTypes.length) return [];
    const connection = await this.conn();
    const ecommMatch = scopeToBusiness(activeEcommerceMatch(productTypes), businessId);
    if (query?.trim()) {
      const search = new RegExp(escapeRegex(query.trim()), "i");
      ecommMatch.$and = [{ $or: ["ecommItemCode", "itemCode"].map((field) => ({ [field]: search })) }];
    }
    const selectedClassifications = Object.entries(classifications)
      .filter((entry): entry is [EcommerceClassification, string | string[]] =>
        (Array.isArray(entry[1]) ? entry[1] : [entry[1]]).some((value) => Boolean(value?.trim())),
      );
    const classificationProjection = selectedClassifications.length
      ? {
          byWeave: 1,
          byFabric: 1,
          byCraft: 1,
          byOccasion: 1,
          byColour: 1,
          weaveDescription: 1,
          fabricDescription: 1,
          craftDescription: 1,
          occasionDescription: 1,
          colourDescription: 1,
          attributes: 1,
        }
      : {};
    const activeDynamicFilters = dynamicFilters.filter((filter) =>
      isSafeEcommerceField(filter.field)
      && (Array.isArray(filter.value) ? filter.value : [filter.value]).some((value) => Boolean(value.trim())),
    );
    const dynamicFilterProjection = Object.fromEntries(
      activeDynamicFilters.map(({ field }) => [field, 1]),
    );
    let ecommerceProducts = await connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
      .find(
        ecommMatch,
        {
          projection: {
            itemId: 1,
            businessId: 1,
            erpDocumentId: 1,
            barcode: 1,
            barcodes: 1,
            publishedBarcodes: 1,
            ...classificationProjection,
            ...dynamicFilterProjection,
            _id: 0,
          },
        },
      )
      .toArray();
    if (selectedClassifications.length) {
      const names = await this.classificationNames(connection, ecommerceProducts);
      ecommerceProducts = ecommerceProducts.filter((product) =>
        selectedClassifications.every(([field, selected]) => {
          const expected = (Array.isArray(selected) ? selected : [selected])
            .map((value) => value.trim().toLocaleLowerCase())
            .filter(Boolean);
          return ecommerceClassificationValues(product, field).some((value) =>
            expected.includes(classificationLabel(value, names)?.toLocaleLowerCase() ?? ""),
          );
        }),
      );
    }
    if (activeDynamicFilters.length) {
      ecommerceProducts = ecommerceProducts.filter((product) =>
        activeDynamicFilters.every(({ field, value }) => {
          const expected = (Array.isArray(value) ? value : [value])
            .map((item) => item.trim().toLocaleLowerCase())
            .filter(Boolean);
          return ecommerceFieldValues(product, field).some((item) =>
            expected.includes(item.toLocaleLowerCase()),
          );
        }),
      );
    }
    // The storefront shows exactly what the ecommerceproduct records point at: the barcodes saved on
    // them (or a directly linked label). A record with neither shows nothing - never every label of its item.
    const isNewArrivals = productTypes.includes(ERP_NEW_ARRIVAL_PRODUCT_TYPE);
    const directLabelIds = new Set<string>();
    const barcodeReferences: { codes: string[]; businessId?: string; itemId?: string }[] = [];
    for (const product of ecommerceProducts) {
      if (product.erpDocumentId != null) directLabelIds.add(String(product.erpDocumentId));
      const rawCodes = savedBarcodes(product);
      const codes = isNewArrivals ? rawCodes.filter(isNewArrivalSeriesCode) : rawCodes;
      if (!codes.length) continue;
      barcodeReferences.push({
        codes,
        businessId: product.businessId == null ? undefined : String(product.businessId),
        itemId: product.itemId == null ? undefined : String(product.itemId),
      });
    }
    if (!directLabelIds.size && !barcodeReferences.length) return [];
    if (subgroupId && barcodeReferences.length) {
      const itemIds = [...new Set(barcodeReferences.flatMap((reference) => (reference.itemId ? [reference.itemId] : [])))]
        .flatMap((itemId) => [itemId, toObjectIdOrString(itemId)]);
      let resolvedSubgroupIds: (string | Types.ObjectId)[] = [subgroupId, toObjectIdOrString(subgroupId)];
      if (!/^[a-f0-9]{24}$/i.test(subgroupId)) {
        const matchedGroups = await connection.db!.collection<{ _id: ErpId }>("productgroup")
          .find({ $or: [{ name: new RegExp(`^${escapeRegex(subgroupId)}$`, "i") }, { subgroupName: new RegExp(`^${escapeRegex(subgroupId)}$`, "i") }] }, { projection: { _id: 1 } })
          .toArray();
        if (matchedGroups.length) {
          resolvedSubgroupIds = matchedGroups.flatMap((g) => [String(g._id), g._id]);
        }
      }
      const items = await connection.db!.collection<{ _id: ErpId; subGroupId?: unknown }>("item")
        .find(
          { _id: { $in: itemIds }, subGroupId: { $in: resolvedSubgroupIds } },
          { projection: { _id: 1 } },
        )
        .toArray();
      const matchingItemIds = new Set(items.map((item) => String(item._id)));
      for (let i = barcodeReferences.length - 1; i >= 0; i--) {
        const itemId = barcodeReferences[i].itemId;
        if (!itemId || !matchingItemIds.has(itemId)) barcodeReferences.splice(i, 1);
      }
    }
    // ERP ids may be stored as strings or ObjectIds, so both forms are matched.
    const directFilter: Record<string, unknown> = {
      $or: [{ _id: { $in: [...directLabelIds].flatMap((id) => [id, toObjectIdOrString(id)]) } }],
    };
    const [directLabels, barcodeLabelIds] = await Promise.all([
      directLabelIds.size
        ? connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.labels)
            .find(directFilter, { projection: { _id: 1, ...(isNewArrivals ? { [B.barcode]: 1 } : {}) } })
            .toArray()
        : Promise.resolve([]),
      this.labelIdsForSavedBarcodes(connection, barcodeReferences),
    ]);
    const filteredDirectLabels = isNewArrivals
      ? directLabels.filter((label) => isNewArrivalSeriesCode(String(label[B.barcode] ?? "")))
      : directLabels;
    return [...new Set([...filteredDirectLabels.map((label) => String(label._id)), ...barcodeLabelIds])];
  }

  /**
   * Labels for barcodes saved on e-commerce products. Barcode numbers repeat across businesses, so a
   * label in the product's own business (original or current) wins; when that business has none, the
   * other labels carrying the barcode are used (the ERP form accepts those too).
   */
  private async labelIdsForSavedBarcodes(
    connection: Connection,
    references: { codes: string[]; businessId?: string }[],
  ): Promise<string[]> {
    const codes = [...new Set(references.flatMap((reference) => reference.codes))];
    if (!codes.length) return [];
    // A barcode typed into the ERP form may differ in case ("8a1935" for 8A1935): match case-insensitively,
    // through exact variants so the barcode index is still used.
    const variants = [...new Set(codes.flatMap((code) => [code.trim(), code.trim().toUpperCase()]))];
    const CHUNK_SIZE = 500;
    const chunks: string[][] = [];
    for (let i = 0; i < variants.length; i += CHUNK_SIZE) {
      chunks.push(variants.slice(i, i + CHUNK_SIZE));
    }
    const chunkResults = await Promise.all(
      chunks.map((chunk) =>
        connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.labels)
          .find(
            { [B.barcode]: { $in: chunk } },
            { projection: { _id: 1, [B.barcode]: 1, [B.businessId]: 1, currentBusinessId: 1 } },
          )
          .toArray()
      )
    );
    const labels = chunkResults.flat();
    const byCode = new Map<string, AnyDoc[]>();
    for (const label of labels) {
      const code = String(label[B.barcode] ?? "").toUpperCase();
      byCode.set(code, [...(byCode.get(code) ?? []), label]);
    }
    const ids = new Set<string>();
    for (const { codes: productCodes, businessId } of references) {
      for (const code of productCodes) {
        const candidates = byCode.get(code.toUpperCase()) ?? [];
        const own = businessId
          ? candidates.filter((label) => String(label[B.businessId] ?? "") === businessId || String(label.currentBusinessId ?? "") === businessId)
          : [];
        for (const label of own.length ? own : candidates) ids.add(String(label._id));
      }
    }
    return [...ids];
  }

  async getProductTypeDynamicFilters(
    productTypes: string[],
    filters: BarcodeDynamicFilterConfig[],
    businessId?: string,
  ): Promise<BarcodeFacets["dynamicFilters"]> {
    const activeFilters = filters.filter((filter) => isSafeEcommerceField(filter.field));
    if (!productTypes.length || !activeFilters.length) return [];
    const connection = await this.conn();
    const projection = Object.fromEntries(activeFilters.map(({ field }) => [field, 1]));
    const products = await connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
      .find(
        scopeToBusiness(activeEcommerceMatch(productTypes), businessId),
        { projection: { ...projection, _id: 0 } },
      )
      .toArray();
    const rawValuesByFilter = new Map<string, Set<string>>();
    for (const filter of activeFilters) {
      rawValuesByFilter.set(filter.key, new Set(products.flatMap((product) => ecommerceFieldValues(product, filter.field))));
    }

    const optionNames = new Map<string, string>();
    for (const filter of activeFilters) {
      const objectIds = [...(rawValuesByFilter.get(filter.key) ?? [])]
        .filter((value) => Types.ObjectId.isValid(value))
        .map((value) => new Types.ObjectId(value));
      if (!objectIds.length) continue;
      for (const collectionName of customFilterCollections(filter)) {
        const options = await connection.db!.collection<{ _id: ErpId; name?: unknown }>(collectionName)
          .find({ _id: { $in: objectIds }, isActive: { $ne: false } }, { projection: { _id: 1, name: 1 } })
          .toArray();
        for (const option of options) {
          if (typeof option.name === "string" && option.name.trim()) {
            optionNames.set(String(option._id), option.name.trim());
          }
        }
      }
    }

    return activeFilters.map((filter) => {
      const counts = new Map<string, number>();
      for (const product of products) {
        for (const value of new Set(ecommerceFieldValues(product, filter.field))) {
          if (/^[a-f0-9]{24}$/i.test(value) && !optionNames.has(value)) continue;
          counts.set(value, (counts.get(value) ?? 0) + 1);
        }
      }
      return {
        ...filter,
        options: [...counts]
          .map(([value, count]) => ({ value, label: optionNames.get(value) ?? value, count }))
          .sort((a, b) => a.label.localeCompare(b.label)),
      };
    });
  }

  async getProductTypeClassifications(
    productTypes: string[],
    businessId?: string,
  ): Promise<Partial<Record<EcommerceClassification, FacetOption[]>>> {
    if (!productTypes.length) return {};
    const connection = await this.conn();
    const products = await connection.db!.collection<AnyDoc>(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
      .find(
        scopeToBusiness(activeEcommerceMatch(productTypes), businessId),
        {
          projection: {
            byWeave: 1,
            byFabric: 1,
            byCraft: 1,
            byOccasion: 1,
            byColour: 1,
            weaveDescription: 1,
            fabricDescription: 1,
            craftDescription: 1,
            occasionDescription: 1,
            colourDescription: 1,
            attributes: 1,
            _id: 0,
          },
        },
      )
      .toArray();
    const names = await this.classificationNames(connection, products);
    const facets: Partial<Record<EcommerceClassification, FacetOption[]>> = {};
    for (const field of Object.keys(ECOMMERCE_CLASSIFICATIONS) as EcommerceClassification[]) {
      const counts = new Map<string, number>();
      for (const product of products) {
        // an id with no name (deleted in the ERP) is not offered as a filter
        const values = new Set(ecommerceClassificationValues(product, field)
          .flatMap((value) => classificationLabel(value, names) ?? []));
        for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      facets[field] = [...counts]
        .map(([value, count]) => ({ value, label: value, count }))
        .sort((a, b) => a.label.localeCompare(b.label));
    }
    return facets;
  }

  async getProductTypeSubgroups(productTypes: string[], businessId?: string): Promise<FacetOption[]> {
    if (!productTypes.length) return [];
    const connection = await this.conn();
    const ecommerceProducts = await connection.db!.collection(ERP_BARCODE_COLLECTIONS.ecommerceProducts)
      .find(
        scopeToBusiness(activeEcommerceMatch(productTypes), businessId),
        { projection: { itemId: 1, businessId: 1, _id: 0 } },
      )
      .toArray();
    const itemIds = [...new Set(ecommerceProducts.flatMap((product) => product.itemId == null ? [] : [String(product.itemId)]))]
      .flatMap((itemId) => [itemId, toObjectIdOrString(itemId)]);
    if (!itemIds.length) return [];
    const items = await connection.db!.collection<{ _id: ErpId; subGroupId?: unknown }>("item")
      .find({ _id: { $in: itemIds }, subGroupId: { $nin: [null, ""] } }, { projection: { _id: 1, subGroupId: 1 } })
      .toArray();
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.subGroupId == null) continue;
      const subgroupId = String(item.subGroupId);
      counts.set(subgroupId, (counts.get(subgroupId) ?? 0) + 1);
    }
    if (!counts.size) return [];
    const subgroupIds = [...counts.keys()].flatMap((id) => [id, toObjectIdOrString(id)]);
    const subgroups = await connection.db!.collection<{ _id: ErpId; name?: unknown; subgroupName?: unknown }>("productgroup")
      .find({ _id: { $in: subgroupIds } }, { projection: { _id: 1, name: 1, subgroupName: 1 } })
      .toArray();
    const names = new Map(subgroups.flatMap((subgroup) => {
      const name = typeof subgroup.name === "string" && subgroup.name.trim()
        ? subgroup.name.trim()
        : typeof subgroup.subgroupName === "string" && subgroup.subgroupName.trim()
          ? subgroup.subgroupName.trim()
          : "";
      return name ? [[String(subgroup._id), name] as const] : [];
    }));
    // A subgroup id with no productgroup name (deleted in the ERP) is not offered as a
    // filter, same as unnamed classification values — the raw id is never shown to shoppers.
    // The id stays usable internally: ?subgroup=<id> still filters the listing.
    return [...counts].flatMap(([value, count]) => {
      const label = names.get(value);
      return label ? [{ value, label, count }] : [];
    }).sort((a, b) => a.label.localeCompare(b.label));
  }

  /**
   * Barcodes are not unique: 234 appear on several labels, sometimes for different products
   * (no unique index, even per business). One indexed query per page counts them so the UI
   * can say that web settings keyed by barcode are shared.
   */
  private async labelsPerBarcode(M: Model<AnyDoc>, docs: AnyDoc[]): Promise<Map<string, number>> {
    const barcodes = Array.from(new Set(docs.map((d) => d[B.barcode]).filter((b): b is string => typeof b === "string" && b !== "")));
    if (!barcodes.length) return new Map();
    const rows = await M.aggregate<{ _id: string; n: number }>([{ $match: { [B.barcode]: { $in: barcodes } } }, { $group: { _id: `$${B.barcode}`, n: { $sum: 1 } } }]);
    return new Map(rows.map((r) => [r._id, r.n]));
  }

  async facets(params: BarcodeListParams = {}): Promise<BarcodeFacets> {
    const M = await this.M();
    const match = this.match(await this.resolveCategoryAliases(params));
    const countBy = (field: string): PipelineStage.FacetPipelineStage[] => [
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
      { $match: { _id: { $nin: [null, ""] } } },
    ];
    const [res] = await M.aggregate<any>([
      ...(Object.keys(match).length ? [{ $match: match }] : []),
      {
        $facet: {
          status: [...countBy(B.status), { $sort: { count: -1 } }],
          uomType: [...countBy(B.uomType), { $sort: { count: -1 } }],
          // productgroup is per business and names repeat ("SAREES" exists in several), so the owning business is fetched too.
          group: [
            ...countBy(B.groupId),
            {
              $lookup: {
                from: ERP_BARCODE_COLLECTIONS.productGroups,
                let: { ref: "$_id" },
                pipeline: [
                  { $match: { $expr: { $eq: ["$_id", { $convert: { input: "$$ref", to: "objectId", onError: null, onNull: null } }] } } },
                  { $project: { _id: 0, n: `$${PRODUCT_GROUP_FIELDS.name}`, b: `$${PRODUCT_GROUP_FIELDS.businessId}` } },
                  { $limit: 1 },
                ],
                as: "pg",
              },
            },
            { $set: { pg: { $first: "$pg" } } },
            { $lookup: { from: ERP_BARCODE_COLLECTIONS.businesses, localField: "pg.b", foreignField: "_id", as: "biz" } },
            { $project: { count: 1, label: "$pg.n", business: { $first: `$biz.${BUSINESS_FIELDS.name}` } } },
          ],
          business: [...countBy(B.businessId), ...(lookupName(ERP_BARCODE_COLLECTIONS.businesses, "_id", BUSINESS_FIELDS.name, "label") as PipelineStage.FacetPipelineStage[])],
          total: [{ $count: "n" }],
        },
      },
    ]);
    type Row = { _id: unknown; count: number; label?: string; business?: string };
    const opt = (r: Row, label?: string): FacetOption => ({ value: String(r._id), label: label ?? String(r._id), count: r.count });
    const byLabel = (a: FacetOption, b: FacetOption) => a.label.localeCompare(b.label);
    // Group ids with no productgroup document (import leftovers like "pc-86") cannot be named, so they are not offered.
    const rawGroups: Row[] = (res?.group ?? []).filter((r: Row) => r.label);
    /* The ERP can hold two productgroups whose names differ only by case
       ("Fabrics" / "FABRICS"). Merge them into one option so shoppers don't
       see the same category twice; the most used spelling wins and the
       counts are added. The option carries the name, and the listing resolves
       it back to every matching group id (see resolveCategoryAliases). */
    const mergedGroups = new Map<string, Row>();
    for (const r of rawGroups) {
      const key = String(r.label).trim().toLowerCase();
      const previous = mergedGroups.get(key);
      if (!previous) {
        mergedGroups.set(key, { ...r });
        continue;
      }
      const total = previous.count + r.count;
      mergedGroups.set(key, r.count > previous.count ? { ...r, count: total } : { ...previous, count: total });
    }
    const groups = [...mergedGroups.values()];
    const nameUses = new Map<string, number>();
    for (const r of groups) nameUses.set(r.label!, (nameUses.get(r.label!) ?? 0) + 1);
    // Internal record ids are never shown to shoppers: an option whose only "label" is a
    // Mongo-style id is not offered as a filter (the id still works via the URL param).
    const noRawId = (o: FacetOption) => !/^[a-f0-9]{24}$/i.test(o.label);
    return {
      status: (res?.status ?? []).map((r: Row) => opt(r)).filter(noRawId),
      uomType: (res?.uomType ?? []).map((r: Row) => opt(r)).filter(noRawId),
      group: groups
        .map((r) => ({ value: r.label!, label: r.label!, count: r.count }))
        .filter(noRawId)
        .sort(byLabel),
      business: (res?.business ?? []).map((r: Row) => opt(r, r.label ?? "Unlisted business")).filter(noRawId).sort(byLabel),
      total: res?.total?.[0]?.n ?? 0,
    };
  }

  async getByBarcode(barcode: string): Promise<BarcodeProduct | null> {
    const M = await this.M();
    const doc = await M.findOne({ [B.barcode]: barcode }, PROJECTION).sort({ _id: -1 }).lean<AnyDoc>();
    if (!doc) return null;
    try {
      const { items } = this.hydrate([doc]);
      return items[0] ?? null;
    } catch {
      return null;
    }
  }

  async getByBarcodes(barcodes: string[]): Promise<BarcodeProduct[]> {
    const uniqueBarcodes = Array.from(new Set(barcodes.filter(Boolean)));
    if (!uniqueBarcodes.length) return [];
    const M = await this.M();
    const docs = await M.aggregate<AnyDoc>([
      { $match: { [B.barcode]: { $in: uniqueBarcodes } } },
      { $sort: { _id: -1 } },
      { $project: PROJECTION },
      ...JOIN_STAGES,
    ]);
    const { items } = this.hydrate(docs);
    const byBarcode = new Map<string, BarcodeProduct>();
    for (const item of items) if (!byBarcode.has(item.barcode)) byBarcode.set(item.barcode, item);
    return uniqueBarcodes.flatMap((barcode) => {
      const item = byBarcode.get(barcode);
      return item ? [item] : [];
    });
  }
}
