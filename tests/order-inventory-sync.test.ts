import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  ordersFindOne,
  ordersFindOneAndUpdate,
  ordersUpdateOne,
  movementsUpdateMany,
  movementsInsertMany,
  commitmentsFind,
  commitmentsUpdateOne,
  commitmentsFindOneAndUpdate,
  erpLabelsFindOne,
  erpLabelsUpdateOne,
  erpMovementsUpdateOne,
  invalidateProductCaches,
} = vi.hoisted(() => ({
  ordersFindOne: vi.fn(),
  ordersFindOneAndUpdate: vi.fn(),
  ordersUpdateOne: vi.fn(),
  movementsUpdateMany: vi.fn(),
  movementsInsertMany: vi.fn(),
  commitmentsFind: vi.fn(),
  commitmentsUpdateOne: vi.fn(),
  commitmentsFindOneAndUpdate: vi.fn(),
  erpLabelsFindOne: vi.fn(),
  erpLabelsUpdateOne: vi.fn(),
  erpMovementsUpdateOne: vi.fn(),
  invalidateProductCaches: vi.fn(),
}));

vi.mock("@/lib/cache-invalidation", () => ({
  invalidateProductCaches,
}));

vi.mock("@/lib/db", () => ({
  getWebConnection: vi.fn(async () => ({})),
  getErpConnection: vi.fn(async () => ({
    db: {
      collection: vi.fn(() => ({
        find: vi.fn(() => ({ toArray: vi.fn(async () => []) })),
      })),
    },
  })),
  getErpWriteConnection: vi.fn(async () => ({
    db: {
      collection: vi.fn((name: string) =>
        name === "stockmovement"
          ? { updateOne: erpMovementsUpdateOne }
          : { findOne: erpLabelsFindOne, updateOne: erpLabelsUpdateOne },
      ),
    },
  })),
  toObjectIdOrString: (v: string) => v,
}));

vi.mock("@/models/erp/order.model", () => ({
  OrderModel: vi.fn(() => ({
    findOne: ordersFindOne,
    findOneAndUpdate: ordersFindOneAndUpdate,
    updateOne: ordersUpdateOne,
  })),
}));

vi.mock("@/models/web/stock-movement.model", () => ({
  StockMovementModel: vi.fn(() => ({
    updateMany: movementsUpdateMany,
    insertMany: movementsInsertMany,
    deleteMany: vi.fn(),
  })),
  InventoryCommitmentModel: vi.fn(() => ({
    find: commitmentsFind,
    updateOne: commitmentsUpdateOne,
    findOneAndUpdate: commitmentsFindOneAndUpdate,
  })),
}));

const { processOrderInventory, releaseOrderInventory } = await import("@/lib/inventory/order-inventory");
const { abandonPendingOrder } = await import("@/lib/order-payments");

describe("order inventory sync & commitment release", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    movementsUpdateMany.mockResolvedValue({ modifiedCount: 1 });
    movementsInsertMany.mockResolvedValue([]);
    ordersUpdateOne.mockResolvedValue({ matchedCount: 1 });
    commitmentsUpdateOne.mockResolvedValue({ matchedCount: 1 });
    erpLabelsUpdateOne.mockResolvedValue({ matchedCount: 1 });
    erpMovementsUpdateOne.mockResolvedValue({ matchedCount: 1 });
  });

  it("releases the website commitment hold once ERP stock is deducted on paid online order", async () => {
    const reservedOrder = {
      _id: "order-id-2",
      orderNo: "WE-20261215-0002",
      createdAt: new Date("2026-12-15T06:30:00Z"),
      items: [{ sku: "12A1654", qty: 1, name: "4-FA" }],
      inventory: {
        status: "Reserved",
        lines: [
          {
            index: 0,
            sku: "12A1654",
            name: "4-FA",
            qty: 1,
            allocations: [
              {
                barcodeLabelId: "label-12a1654",
                barcode: "12A1654",
                itemCode: "4-FA",
                uom: "MTR",
                qty: 1,
                onHand: 34.5,
                availableStockAfter: 33.5,
              },
            ],
          },
        ],
      },
    };
    ordersFindOne.mockReturnValue({ lean: vi.fn(async () => reservedOrder) });
    ordersFindOneAndUpdate.mockReturnValue({ lean: vi.fn(async () => reservedOrder) });
    erpLabelsFindOne.mockResolvedValue({
      _id: "label-12a1654",
      barcodeNo: "12A1654",
      status: "IN_STOCK",
      qtyNum: 34.5,
      uom: "MTR",
    });

    const result = await processOrderInventory("WE-20261215-0002", {
      kind: "deduct",
      trigger: "payment_paid",
      by: "payment",
    });

    expect(result.status).toBe("Deducted");
    expect(result.lines[0].allocations[0].erpDeducted).toBe(true);
    expect(result.lines[0].allocations[0].onHand).toBe(33.5);
    expect(erpLabelsUpdateOne).toHaveBeenCalledWith(
      { _id: "label-12a1654", status: "IN_STOCK", qtyNum: 34.5 },
      expect.objectContaining({
        $set: expect.objectContaining({ qtyNum: 33.5, qty: "33.5" }),
      }),
      undefined,
    );
    expect(commitmentsUpdateOne).toHaveBeenCalledWith(
      { _id: "label-12a1654", committed: { $gte: 1 } },
      expect.objectContaining({ $inc: { committed: -1 } }),
    );
    expect(invalidateProductCaches).toHaveBeenCalled();
  });

  it("does not decrement another order's commitment when restoring an already ERP-deducted order", async () => {
    const deductedOrder = {
      _id: "order-id-2",
      orderNo: "WE-20261215-0002",
      createdAt: new Date("2026-12-15T06:30:00Z"),
      inventory: {
        status: "Deducted",
        lines: [
          {
            index: 0,
            sku: "12A1654",
            qty: 1,
            allocations: [
              {
                barcodeLabelId: "label-12a1654",
                barcode: "12A1654",
                uom: "MTR",
                qty: 1,
                erpDeducted: true,
              },
            ],
          },
        ],
      },
    };
    ordersFindOne.mockReturnValue({ lean: vi.fn(async () => deductedOrder) });
    ordersFindOneAndUpdate.mockReturnValue({ lean: vi.fn(async () => deductedOrder) });
    erpLabelsFindOne.mockResolvedValue({
      _id: "label-12a1654",
      barcodeNo: "12A1654",
      status: "IN_STOCK",
      qtyNum: 33.5,
      uom: "MTR",
    });

    const res = await releaseOrderInventory("WE-20261215-0002", {
      trigger: "order_cancelled",
      by: "admin",
    });

    expect(res.status).toBe("Restored");
    expect(commitmentsUpdateOne).not.toHaveBeenCalled();
    expect(erpLabelsUpdateOne).toHaveBeenCalledWith(
      { _id: "label-12a1654" },
      expect.objectContaining({
        $set: expect.objectContaining({ qtyNum: 34.5, qty: "34.5" }),
      }),
      undefined,
    );
  });

  it("cancels and releases reserved stock when abandoning a Failed Razorpay order", async () => {
    const failedOrder = {
      _id: "order-id-1",
      orderNo: "WE-20261215-0001",
      createdAt: new Date("2026-12-15T06:21:00Z"),
      inventory: {
        status: "Reserved",
        lines: [
          {
            index: 0,
            sku: "12A1654",
            qty: 2,
            allocations: [
              {
                barcodeLabelId: "label-12a1654",
                barcode: "12A1654",
                uom: "MTR",
                qty: 2,
              },
            ],
          },
        ],
      },
    };
    ordersFindOneAndUpdate.mockReturnValue({ lean: vi.fn(async () => failedOrder) });
    ordersFindOne.mockReturnValue({ lean: vi.fn(async () => failedOrder) });

    await abandonPendingOrder("order_rzp_failed_1");

    expect(ordersFindOneAndUpdate.mock.calls[0][0]).toEqual({
      paymentGatewayOrderId: "order_rzp_failed_1",
      paymentStatus: { $in: ["Pending", "Failed"] },
      orderStatus: "Placed",
    });
    expect(commitmentsUpdateOne).toHaveBeenCalledWith(
      { _id: "label-12a1654", committed: { $gte: 2 } },
      expect.objectContaining({ $inc: { committed: -2 } }),
    );
  });
});
