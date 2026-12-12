import { beforeEach, describe, expect, it, vi } from "vitest";

const { aggregate, countDocuments } = vi.hoisted(() => ({
  aggregate: vi.fn(),
  countDocuments: vi.fn(),
}));

vi.mock("@/models/erp/barcode-label.model", () => ({
  BarcodeLabelModel: () => ({ aggregate, countDocuments }),
}));

const { MongoBarcodeLabelRepository, buildBarcodeMatch } = await import("@/repositories/mongo/barcode-label.repository");

describe("barcode label series", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    aggregate.mockResolvedValue([]);
    countDocuments.mockResolvedValue(0);
  });

  it.each(["8A", "9A"])("filters the ERP barcode field by the %s series prefix", async (seriesPrefix) => {
    const repository = new MongoBarcodeLabelRepository(async () => ({} as never));

    await repository.list({ group: "sarees-group", seriesPrefix, limit: 8 });

    expect(aggregate.mock.calls[0][0][0].$match).toEqual({
      $and: [
        { barcodeNo: new RegExp(`^${seriesPrefix}`, "i") },
        { groupId: "sarees-group" },
      ],
    });
  });

  it("filters category labels by exact referenced barcodeLabel IDs before pagination", async () => {
    const repository = new MongoBarcodeLabelRepository(async () => ({} as never));

    await repository.list({ labelIds: ["6a9905f8ee2f8f36193a0ce2"], limit: 96 });

    expect(aggregate.mock.calls[0][0][0].$match._id.$in[0].toString()).toBe("6a9905f8ee2f8f36193a0ce2");
  });

  it("uses the label's own ERP image URL when the record has one", async () => {
    aggregate.mockImplementation(async (pipeline: Array<Record<string, unknown>>) =>
      pipeline[0]?.$group
        ? [{ _id: "8A2524", n: 1 }]
        : [{ _id: "label-1", barcodeNo: "8A2524", status: "IN_STOCK", imageUrl: "https://templeimg.blr1.digitaloceanspaces.com/8A2524.jpg" }],
    );
    const repository = new MongoBarcodeLabelRepository(async () => ({} as never));

    const result = await repository.list({ status: "IN_STOCK", limit: 1 });

    expect(result.items[0].image).toBe("https://templeimg.blr1.digitaloceanspaces.com/8A2524.jpg");
  });

  it("resolves unique existing barcodeLabel IDs from exact ERP Item group references", async () => {
    const itemAggregate = vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([{ _id: "label-1" }, { _id: "label-2" }]) });
    const collection = vi.fn(() => ({ aggregate: itemAggregate }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForItemGroups(["6a9905f8ee2f8f36193a0ce2"])).resolves.toEqual(["label-1", "label-2"]);
    const pipeline = itemAggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toMatchObject({
      group: { $in: [expect.anything()] },
      "barcodeManagement.sourceBarcodeLabel": { $type: "objectId" },
    });
    expect(pipeline[0].$match.group.$in[0].toString()).toBe("6a9905f8ee2f8f36193a0ce2");
    expect(pipeline[1]).toEqual({ $group: { _id: "$barcodeManagement.sourceBarcodeLabel" } });
    expect(pipeline[2]).toEqual({ $lookup: { from: "barcodeLabel", localField: "_id", foreignField: "_id", as: "label" } });
  });

  it("shows only the barcodes saved on published ERP e-commerce products, never every label of their item", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { itemId: "item-1", businessId: "business-1", barcode: "8A1001" },
        { itemId: "item-2", businessId: "business-1", barcode: "8A2002" },
        // saved without a barcode: nothing is shown for it
        { itemId: "item-3", businessId: "business-1" },
      ]),
    });
    const labelFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: "label-1", barcodeNo: "8A1001", itemId: "item-1", businessId: "business-1" },
        { _id: "label-2", barcodeNo: "8A2002", itemId: "item-2", businessId: "business-1" },
      ]),
    });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind : labelFind,
    }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForProductTypes(["SAREES"])).resolves.toEqual(["label-1", "label-2"]);
    expect(ecommerceFind).toHaveBeenCalledWith(
      { productType: { $in: ["SAREES"] }, status: { $in: ["active", "Active", "ACTIVE"] }, isPublished: true },
      { projection: { itemId: 1, businessId: 1, erpDocumentId: 1, barcode: 1, barcodes: 1, publishedBarcodes: 1, _id: 0 } },
    );
    expect(labelFind).toHaveBeenCalledTimes(1);
    expect(labelFind).toHaveBeenCalledWith(
      { barcodeNo: { $in: ["8A1001", "8A2002"] } },
      { projection: { _id: 1, barcodeNo: 1, businessId: 1, currentBusinessId: 1, itemId: 1 } },
    );
  });

  it("searches active e-commerce item codes and resolves their barcode labels", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ itemId: "item-10", businessId: "business-1", barcode: "8A0010" }]),
    });
    const labelFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ _id: "label-10", barcodeNo: "8A0010", itemId: "item-10", businessId: "business-1" }]),
    });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind : labelFind,
    }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForProductTypes(["SAREES"], undefined, "10A2312")).resolves.toEqual(["label-10"]);
    expect(ecommerceFind).toHaveBeenCalledWith(
      {
        productType: { $in: ["SAREES"] },
        status: { $in: ["active", "Active", "ACTIVE"] },
        isPublished: true,
        $and: [{
          $or: [
            { ecommItemCode: /10A2312/i },
            { itemCode: /10A2312/i },
          ],
        }],
      },
      { projection: { itemId: 1, businessId: 1, erpDocumentId: 1, barcode: 1, barcodes: 1, publishedBarcodes: 1, _id: 0 } },
    );
  });

  it("resolves e-commerce records linked directly to a barcode label", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ erpDocumentId: "6abd1a091dd6ac4f2056d3c4" }]),
    });
    const labelFind = vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([{ _id: "6abd1a091dd6ac4f2056d3c4" }]) });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind : labelFind,
    }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForProductTypes(["SAREES"])).resolves.toEqual(["6abd1a091dd6ac4f2056d3c4"]);
    expect(labelFind).toHaveBeenCalledWith(
      { $or: [{ _id: { $in: ["6abd1a091dd6ac4f2056d3c4", expect.anything()] } }] },
      { projection: { _id: 1 } },
    );
  });

  it("does not query barcode labels when no published e-commerce products are found", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) });
    const labelFind = vi.fn();
    const collection = vi.fn((name: string) => ({ find: name === "ecommerceproduct" ? ecommerceFind : labelFind }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForProductTypes(["FABRICS"])).resolves.toEqual([]);
    expect(labelFind).not.toHaveBeenCalled();
  });

  it("filters published category products by their ERP item subgroup", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { itemId: "item-1", businessId: "business-1", barcode: "8A0001" },
        { itemId: "item-2", businessId: "business-1", barcode: "8A0002" },
      ]),
    });
    const itemFind = vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([{ _id: "item-2" }]) });
    const subgroupFind = vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([{ _id: "subgroup-2" }]) });
    const labelFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ _id: "label-2", barcodeNo: "8A0002", itemId: "item-2", businessId: "business-1" }]),
    });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind
        : name === "item" ? itemFind
          : name === "productgroup" ? subgroupFind
            : labelFind,
    }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForProductTypes(["SAREES"], "subgroup-2")).resolves.toEqual(["label-2"]);
    expect(itemFind).toHaveBeenCalledWith(
      { _id: { $in: ["item-1", "item-1", "item-2", "item-2"] }, subGroupId: { $in: ["subgroup-2", "subgroup-2"] } },
      { projection: { _id: 1 } },
    );
    expect(labelFind).toHaveBeenCalledWith(
      { barcodeNo: { $in: ["8A0002"] } },
      { projection: { _id: 1, barcodeNo: 1, businessId: 1, currentBusinessId: 1, itemId: 1 } },
    );
  });

  it("filters storefront products by the selected ERP e-commerce weave", async () => {
    const weaveId = "64a000000000000000000001";
    const secondWeaveId = "64a000000000000000000002";
    const businessId = "64a000000000000000000099";
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { itemId: "item-1", businessId, barcode: "8A0001", byWeave: [weaveId], byCraft: ["Zari"] },
        { itemId: "item-2", businessId, barcode: "8A0002", byWeave: [secondWeaveId], byCraft: ["Zari"] },
        { itemId: "item-3", businessId, barcode: "8A0003", byWeave: [weaveId], byCraft: ["Embroidery"] },
      ]),
    });
    const optionsFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: weaveId, name: "Brocade" },
        { _id: secondWeaveId, name: "Chiffon" },
      ]),
    });
    const labelFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: "label-1", barcodeNo: "8A0001", itemId: "item-1", businessId },
        { _id: "label-2", barcodeNo: "8A0002", itemId: "item-2", businessId },
      ]),
    });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind : name === "byweave" ? optionsFind : labelFind,
    }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForProductTypes(
      ["SAREES"],
      undefined,
      undefined,
      { weave: ["Brocade", "Chiffon"], craft: "Zari" },
      businessId,
    )).resolves.toEqual(["label-1", "label-2"]);
    expect(ecommerceFind.mock.calls[0][0].businessId.$in.map(String)).toEqual([businessId, businessId]);
    expect(optionsFind).toHaveBeenCalledOnce();
    expect(optionsFind.mock.calls[0][0]._id.$in.map(String)).toEqual([weaveId, secondWeaveId]);
    expect(optionsFind.mock.calls[0][0].isActive).toEqual({ $ne: false });
    expect(optionsFind.mock.calls[0][1]).toEqual({ projection: { _id: 1, name: 1 } });
    expect(labelFind).toHaveBeenCalledWith(
      { barcodeNo: { $in: ["8A0001", "8A0002"] } },
      { projection: { _id: 1, barcodeNo: 1, businessId: 1, currentBusinessId: 1, itemId: 1 } },
    );
  });

  it("shows only the labels of the barcodes saved on an ERP product, preferring the product's business", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        // saved against barcode 8A1929, which also exists in two other businesses
        { itemId: "item-1", businessId: "business-1", barcode: "8A1929" },
        // saved against 8A3147, which only exists in another business: those labels are used
        { itemId: "item-2", businessId: "business-1", barcode: "8A3147", barcodes: ["8A3148", " "] },
        // no barcode saved: shows nothing
        { itemId: "item-3", businessId: "business-1" },
        // typed in lower case in the ERP form: still finds label 8A1935
        { itemId: "item-4", businessId: "business-1", barcode: "8a1935" },
      ]),
    });
    const labelFind = vi.fn((query: Record<string, unknown>) => ({
      toArray: vi.fn().mockResolvedValue(
        "barcodeNo" in query
          ? [
              { _id: "own", barcodeNo: "8A1929", itemId: "item-1", businessId: "business-1" },
              { _id: "other-a", barcodeNo: "8A1929", itemId: "other-item", businessId: "business-2" },
              { _id: "moved", barcodeNo: "8A1929", itemId: "item-1", businessId: "business-3", currentBusinessId: "business-1" },
              { _id: "elsewhere", barcodeNo: "8A3147", itemId: "item-2", businessId: "business-2" },
              { _id: "additional", barcodeNo: "8A3148", itemId: "item-2", businessId: "business-1" },
              { _id: "upper-case", barcodeNo: "8A1935", itemId: "item-4", businessId: "business-1" },
            ]
          : [{ _id: "item-3-label" }],
      ),
    }));
    const collection = vi.fn((name: string) => ({ find: name === "ecommerceproduct" ? ecommerceFind : labelFind }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForProductTypes(["SAREES"])).resolves.toEqual(["own", "moved", "elsewhere", "additional", "upper-case"]);
    expect(labelFind).toHaveBeenCalledTimes(1);
    expect(labelFind).toHaveBeenCalledWith(
      { barcodeNo: { $in: ["8A1929", "8A3147", "8A3148", "8a1935", "8A1935"] } },
      { projection: { _id: 1, barcodeNo: 1, businessId: 1, currentBusinessId: 1, itemId: 1 } },
    );
  });

  it("falls back to barcode matches when an e-commerce product has no matching label itemId", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { itemId: "item-precut", businessId: "business-1", publishedBarcodes: ["10A1649"] },
        { businessId: "business-1", publishedBarcodes: ["4A1175"] },
      ]),
    });
    const labelFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: "label-10a", barcodeNo: "10A1649", itemId: "item-fabric", businessId: "business-1" },
        { _id: "label-4a", barcodeNo: "4A1175", itemId: "item-fabric", businessId: "business-1" },
      ]),
    });
    const collection = vi.fn((name: string) => ({ find: name === "ecommerceproduct" ? ecommerceFind : labelFind }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getLabelIdsForProductTypes(["PRE-CUT FABRICS"])).resolves.toEqual(["label-10a", "label-4a"]);
  });

  it("loads current ERP e-commerce classification values for category filters", async () => {
    const weaveId = "64a000000000000000000001";
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { byWeave: [weaveId] },
        { byWeave: [weaveId] },
      ]),
    });
    const optionsFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ _id: weaveId, name: "Brocade" }]),
    });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind : optionsFind,
    }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getProductTypeClassifications(["SAREES"])).resolves.toMatchObject({
      weave: [{ value: "Brocade", label: "Brocade", count: 2 }],
      fabric: [],
      craft: [],
      occasion: [],
      color: [],
    });
  });

  it("loads custom byFabrics options from ecommercefiltervalues", async () => {
    const fabricId = "64a0000000000000000000f1";
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ byFabrics: [fabricId] }, { byFabrics: [fabricId] }]),
    });
    const customFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ _id: fabricId, name: "COTTON" }]),
    });
    const emptyFind = vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind : name === "ecommercefiltervalues" ? customFind : emptyFind,
    }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getProductTypeDynamicFilters(
      ["FABRICS"],
      [{ key: "filter_by-fabrics", field: "byFabrics", label: "by fabrics", selectionMode: "multiple", placement: "both" }],
      "business-1",
    )).resolves.toEqual([{
      key: "filter_by-fabrics",
      field: "byFabrics",
      label: "by fabrics",
      selectionMode: "multiple",
      placement: "both",
      options: [{ value: fabricId, label: "COTTON", count: 2 }],
    }]);
    expect(customFind).toHaveBeenCalledWith(
      { _id: { $in: [expect.anything()] }, isActive: { $ne: false }, deletedAt: null },
      { projection: { _id: 1, name: 1 } },
    );
  });

  it("counts eligible barcode products rather than parent ecommerceproduct docs for classification and custom filters", async () => {
    const designBanarasi = "6b0a74296c5a6e399c952978";
    const designDead = "6b0a74296c5a6e399c952999";
    const weaveSilk = "64a0000000000000000000a1";
    const weaveDead = "64a0000000000000000000a2";
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        {
          itemId: "item-1",
          businessId: "business-1",
          publishedBarcodes: ["7A2480", "7A2473", "7A9999"],
          byWeave: [weaveSilk],
          customFilters: { byDesign: [designBanarasi] },
        },
        {
          itemId: "item-2",
          businessId: "business-1",
          publishedBarcodes: ["7A0000"],
          byWeave: [weaveDead],
          customFilters: { byDesign: [designDead] },
        },
      ]),
    });
    const labelFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: "label-1", barcodeNo: "7A2480", itemId: "item-1", businessId: "business-1" },
        { _id: "label-2", barcodeNo: "7A2473", itemId: "item-1", businessId: "business-1" },
        { _id: "label-3", barcodeNo: "7A9999", itemId: "item-1", businessId: "business-1" },
        { _id: "label-4", barcodeNo: "7A0000", itemId: "item-2", businessId: "business-1" },
      ]),
    });
    const weaveFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: weaveSilk, name: "Silk" },
        { _id: weaveDead, name: "Dead Weave" },
      ]),
    });
    const customFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: designBanarasi, name: "BANARASI" },
        { _id: designDead, name: "EMPTY DESIGN" },
      ]),
    });
    const emptyFind = vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind
        : name === "barcodeLabel" ? labelFind
          : name === "byweave" ? weaveFind
            : name === "ecommercefiltervalues" ? customFind
              : emptyFind,
    }));
    aggregate.mockResolvedValueOnce([
      { _id: "label-1", barcodeNo: "7A2480", itemId: "item-1", businessId: "business-1" },
      { _id: "label-2", barcodeNo: "7A2473", itemId: "item-1", businessId: "business-1" },
    ]);
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    const facets = await repository.getProductTypeClassifications(
      ["FABRICS"],
      "business-1",
      ["byDesign"],
      { excludedBarcodes: ["7A9999"], minFabricLength: 4.5 },
    );

    expect(facets.weave).toEqual([{ value: "Silk", label: "Silk", count: 2 }]);
    expect(facets.byDesign).toEqual([{ value: designBanarasi, label: "BANARASI", count: 2 }]);
  });

  it("counts eligible barcode labels in each published ERP subgroup", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { itemId: "item-1", businessId: "business-1", barcode: "8A1001" },
        { itemId: "item-2", businessId: "business-1", barcode: "8A1002" },
      ]),
    });
    const itemFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: "item-1", subGroupId: "subgroup-1" },
        { _id: "item-2", subGroupId: "subgroup-1" },
      ]),
    });
    const subgroupFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ _id: "subgroup-1", name: "Kanchipuram" }]),
    });
    const labelFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: "label-1", barcodeNo: "8A1001", itemId: "item-1", businessId: "business-1" },
        { _id: "label-2", barcodeNo: "8A1002", itemId: "item-2", businessId: "business-1" },
      ]),
    });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind
        : name === "item" ? itemFind
          : name === "productgroup" ? subgroupFind
            : labelFind,
    }));
    aggregate.mockResolvedValue([{ _id: "label-1", itemId: "item-1" }, { _id: "label-2", itemId: "item-2" }]);
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    await expect(repository.getProductTypeSubgroups(
      ["SAREES"],
      undefined,
      { excludedBarcodes: ["8A9000"], minFabricLength: 4.5 },
    )).resolves.toEqual([
      { value: "subgroup-1", label: "Kanchipuram", count: 2 },
    ]);
    const subgroupMatch = aggregate.mock.calls[0][0][0].$match.$and;
    expect(subgroupMatch).toContainEqual({ status: "IN_STOCK" });
    expect(subgroupMatch).toContainEqual({ barcodeNo: { $nin: ["8A9000"] } });
    expect(subgroupMatch.filter((clause: Record<string, unknown>) => "$expr" in clause)).toHaveLength(2);
    expect(subgroupFind).toHaveBeenCalledWith(
      { _id: { $in: ["subgroup-1", "subgroup-1"] } },
      { projection: { _id: 1, name: 1, subgroupName: 1 } },
    );
  });

  it("counts subgroup labels consistently with getLabelIdsForProductTypes when label itemId falls back via ecommerce itemId", async () => {
    const ecommerceFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { itemId: "item-1", businessId: "business-1", barcode: "8A1001" },
        { itemId: "item-1", businessId: "business-1", barcode: "8A1002" },
      ]),
    });
    const itemFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ _id: "item-1", subGroupId: "subgroup-sarees" }]),
    });
    const subgroupFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ _id: "subgroup-sarees", name: "Sarees" }]),
    });
    const labelFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([
        { _id: "label-1", barcodeNo: "8A1001", itemId: "item-1", businessId: "business-1" },
        { _id: "label-2", barcodeNo: "8A1002", itemId: "other-item", businessId: "business-1" },
      ]),
    });
    const collection = vi.fn((name: string) => ({
      find: name === "ecommerceproduct" ? ecommerceFind
        : name === "item" ? itemFind
          : name === "productgroup" ? subgroupFind
            : labelFind,
    }));
    aggregate.mockResolvedValue([
      { _id: "label-1", barcodeNo: "8A1001", itemId: "item-1" },
      { _id: "label-2", barcodeNo: "8A1002", itemId: "other-item" },
    ]);
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);

    const [listedIds, subgroups] = await Promise.all([
      repository.getLabelIdsForProductTypes(["SAREES"], "subgroup-sarees"),
      repository.getProductTypeSubgroups(["SAREES"]),
    ]);

    expect(listedIds).toEqual(["label-1", "label-2"]);
    expect(subgroups).toEqual([{ value: "subgroup-sarees", label: "Sarees", count: 2 }]);
  });

  it("limits public catalogues to in-stock labels with positive quantity", async () => {
    const repository = new MongoBarcodeLabelRepository(async () => ({} as never));

    await repository.list({ availableOnly: true, limit: 48 });

    const match = aggregate.mock.calls[0][0][0].$match.$and;
    expect(match[0]).toEqual({ status: "IN_STOCK" });
    expect(match[1].$expr.$gte[1]).toBe(1);

  });

  it("keeps status-only filters separate from public availability filters", async () => {
    const repository = new MongoBarcodeLabelRepository(async () => ({} as never));

    await repository.list({ inStockStatusOnly: true, limit: 48 });

    expect(aggregate.mock.calls[0][0][0].$match).toEqual({ status: "IN_STOCK" });
  });

  it("matches a detail URL to one ERP label by barcode", async () => {
    const repository = new MongoBarcodeLabelRepository(async () => ({} as never));

    await repository.list({ barcodes: ["8A1101"], limit: 1 });

    expect(aggregate.mock.calls[0][0][0].$match).toEqual({ barcodeNo: { $in: ["8A1101"] } });
  });

  it("count() and list() share one filter builder; sorting and pagination stay intact", async () => {
    const repository = new MongoBarcodeLabelRepository(async () => ({} as never));
    const params = {
      labelIds: ["6a9905f8ee2f8f36193a0ce2"],
      availableOnly: true,
      minFabricLength: 4.5,
      sort: "price_asc" as const,
      page: 2,
      limit: 12,
    };
    const expectedMatch = buildBarcodeMatch(params);
    countDocuments.mockResolvedValue(602);

    expect(await repository.count(params)).toBe(602);
    expect(countDocuments).toHaveBeenCalledWith(expectedMatch);

    aggregate.mockResolvedValue([]);
    await repository.list(params);
    const pipeline = aggregate.mock.calls.at(-1)![0] as Array<Record<string, unknown>>;
    expect(pipeline[0].$match).toEqual(expectedMatch);
    expect(pipeline).toContainEqual({ $skip: 12 });
    expect(pipeline).toContainEqual({ $limit: 12 });
    expect(pipeline.some((stage) => "$sort" in stage)).toBe(true);
  });

  it("merges category groups whose names differ only by case", async () => {
    aggregate.mockResolvedValueOnce([{
      status: [],
      uomType: [],
      business: [],
      total: [{ n: 511 }],
      group: [
        { _id: "group-1", count: 506, label: "Fabrics" },
        { _id: "group-2", count: 5, label: "FABRICS" },
      ],
    }]);
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection: vi.fn(() => ({})) } }) as never);

    await expect(repository.facets()).resolves.toMatchObject({
      group: [{ value: "Fabrics", label: "Fabrics", count: 511 }],
    });
  });

  it("applies a category label filter to every productgroup with that name", async () => {
    const groupFind = vi.fn().mockReturnValue({
      toArray: vi.fn().mockResolvedValue([{ _id: "group-1" }, { _id: "group-2" }]),
    });
    const collection = vi.fn((name: string) => ({
      find: name === "productgroup" ? groupFind : vi.fn(),
      findOne: vi.fn().mockResolvedValue(null),
    }));
    const repository = new MongoBarcodeLabelRepository(async () => ({ db: { collection } }) as never);
    aggregate.mockResolvedValue([]);

    await repository.list({ group: "Fabrics", limit: 8 });

    const pipeline = aggregate.mock.calls.at(-1)![0] as Array<Record<string, unknown>>;
    const match = pipeline[0].$match as { $or?: Record<string, unknown>[] };
    expect(match.$or).toEqual([{ groupId: { $in: ["group-1", "group-2"] } }]);
  });
});
