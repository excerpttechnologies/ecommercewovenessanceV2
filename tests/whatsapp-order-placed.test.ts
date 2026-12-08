import { beforeEach, describe, expect, it, vi } from "vitest";

const { orderFindOne, afterCallback, sendCustomerTemplate, sendOwnerTemplate } = vi.hoisted(() => ({
  orderFindOne: vi.fn(),
  afterCallback: vi.fn(),
  sendCustomerTemplate: vi.fn(),
  sendOwnerTemplate: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ getWebConnection: vi.fn(async () => ({})) }));
vi.mock("@/models/erp/order.model", () => ({
  OrderModel: () => ({ findOne: orderFindOne }),
}));
vi.mock("@/lib/whatsapp/config", () => ({
  getWhatsAppConfig: () => ({
    ownerPhone: "919999999999",
    customerOrderTemplate: "order_customer",
    ownerOrderTemplate: "order_owner",
    orderPlacedTemplateLang: "en",
  }),
}));
vi.mock("@/lib/whatsapp/templates", () => ({
  sendOrderPlacedCustomerTemplate: sendCustomerTemplate,
  sendOrderPlacedOwnerTemplate: sendOwnerTemplate,
}));
vi.mock("next/server", () => ({ after: afterCallback }));

const { queueOrderPlacedMessages } = await import("@/lib/whatsapp/order-placed");

const order = {
  orderNo: "WE-2001",
  netAmount: 2499,
  paymentMode: "COD",
  shippingAddress: { name: "Asha Rao", phone: "9876543210" },
  items: [{ name: "Silk Saree", qty: 2 }],
};

beforeEach(() => {
  vi.clearAllMocks();
  orderFindOne.mockReturnValue({ lean: async () => order });
  sendCustomerTemplate.mockResolvedValue({ messageId: "wamid.customer" });
  sendOwnerTemplate.mockRejectedValue(new Error("Owner template unavailable"));
});

describe("order placement WhatsApp notifications", () => {
  it("schedules delivery after the response and settles customer/owner failures independently", async () => {
    await queueOrderPlacedMessages("WE-2001");
    expect(sendCustomerTemplate).not.toHaveBeenCalled();

    const run = afterCallback.mock.calls[0][0] as () => Promise<void>;
    await run();

    expect(sendCustomerTemplate).toHaveBeenCalledWith(
      "919876543210",
      expect.objectContaining({ orderNo: "WE-2001", paymentMode: "COD" }),
      expect.any(Object),
    );
    expect(sendOwnerTemplate).toHaveBeenCalledWith(
      "919999999999",
      expect.objectContaining({ items: [{ name: "Silk Saree", qty: 2 }] }),
      expect.any(Object),
    );
  });
});
