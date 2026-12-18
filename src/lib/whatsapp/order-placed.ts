import { getWebConnection } from "@/lib/db";
import { OrderModel } from "@/models/erp/order.model";
import type { AnyDoc } from "@/models/_util";
import { getWhatsAppConfig } from "./config";
import { WhatsAppError, whatsAppErrorDiagnostics } from "./client";
import { normaliseWhatsAppNumber } from "./phone";
import {
  sendOrderPlacedCustomerTemplate,
  sendOrderPlacedOwnerTemplate,
  type OrderPlacedMessageSource,
} from "./templates";

async function sendOrderPlacedMessages(orderNo: string) {
  const order = await OrderModel(await getWebConnection()).findOne({ orderNo }).lean<AnyDoc>();
  if (!order) {
    console.error("[whatsapp] order placement notification skipped", { orderNo, reason: "ORDER_NOT_FOUND" });
    return;
  }

  const config = getWhatsAppConfig();
  const source: OrderPlacedMessageSource = {
    orderNo: String(order.orderNo),
    erpInvoiceNo: typeof order.erpInvoiceNo === "string" ? order.erpInvoiceNo : null,
    netAmount: Number(order.netAmount ?? 0),
    paymentMode: String(order.paymentMode ?? ""),
    shippingAddress: order.shippingAddress,
    items: Array.isArray(order.items) ? order.items : [],
  };
  const customerPhone = normaliseWhatsAppNumber(String(order.shippingAddress?.phone ?? ""))?.e164;
  const ownerPhone = normaliseWhatsAppNumber(config.ownerPhone)?.e164;
  const isCodOrPaid = String(order.paymentMode ?? "").toUpperCase() === "COD" || String(order.paymentStatus ?? "") === "Paid";
  const sends = [
    ...(isCodOrPaid
      ? [
          {
            label: "customer order confirmation",
            send: () => {
              if (!customerPhone) throw new WhatsAppError("WHATSAPP_BAD_NUMBER", "Customer WhatsApp number is invalid.", 422);
              return sendOrderPlacedCustomerTemplate(customerPhone, source, config);
            },
          },
        ]
      : []),
    {
      label: "owner order alert",
      send: () => {
        if (!ownerPhone) throw new WhatsAppError("WHATSAPP_BAD_NUMBER", "Owner WhatsApp number is invalid or missing.", 422);
        return sendOrderPlacedOwnerTemplate(ownerPhone, source, config);
      },
    },
  ];

  const results = await Promise.allSettled(sends.map(({ send }) => Promise.resolve().then(send)));
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error(`[whatsapp] ${sends[index].label} failed`, {
        orderNo,
        ...whatsAppErrorDiagnostics(result.reason),
      });
    }
  });
}

/** Run order-placement notifications after the response; neither delivery can block checkout. */
export async function queueOrderPlacedMessages(orderNo: string): Promise<void> {
  const run = async () => {
    try {
      await sendOrderPlacedMessages(orderNo);
    } catch (error) {
      console.error("[whatsapp] could not send order placement notifications", {
        orderNo,
        ...whatsAppErrorDiagnostics(error),
      });
    }
  };
  try {
    const { after } = await import("next/server");
    after(run);
  } catch {
    void run();
  }
}
