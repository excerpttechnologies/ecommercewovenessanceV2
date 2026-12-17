import { Barcode } from "@/components/ui/barcode";
import { InvoiceBarcodeBlock } from "@/components/admin/invoice/invoice-barcode-block";
import { ShippingChargesTable } from "@/components/admin/invoice/shipping-charges-table";
import { formatINR } from "@/lib/utils";
import type { ShippingInvoiceData } from "@/lib/invoice/build";

const MAROON = "#7a1e2b";
const INK = "#1f1b24";
const MUTED = "#6b6672";
const LINE = "#d9d2d5";

const dash = (v?: string | null) => (v && String(v).trim() ? String(v) : "Not available");
const money = (n: number) => {
  const safe = Number.isFinite(n) ? n : 0;
  return Math.round(safe * 100) % 100 === 0 ? formatINR(safe) : formatINR(safe, { decimals: 2 });
};
const money2 = (n: number) => formatINR(Number.isFinite(n) ? n : 0, { decimals: 2 });

const cell: React.CSSProperties = { border: `1px solid ${LINE}`, padding: "5px 6px", verticalAlign: "top" };
const th: React.CSSProperties = {
  ...cell,
  background: "#f7f2f3",
  fontSize: "8px",
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  color: MAROON,
  fontWeight: 700,
};
const label: React.CSSProperties = {
  fontSize: "7.5px",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: MUTED,
  margin: 0,
  fontWeight: 600,
};

function Field({ name, value }: { name: string; value: React.ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", lineHeight: 1.6 }}>
      <span style={{ color: MUTED }}>{name}</span>
      <span style={{ textAlign: "right", fontWeight: 600 }}>{value}</span>
    </div>
  );
}

export function ShippingInvoiceDocument({ data }: { data: ShippingInvoiceData }) {
  const { business, deliveryAddress, shipment, payment, items } = data;
  const dateOnly = new Date(data.generatedAt).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const qrPayload = {
    invoiceType: "SHIPPING_INVOICE",
    shippingRef: data.shippingRef,
    generatedAt: data.generatedAt,
    orderNo: data.orderNo,
    seller: {
      name: business.name,
      legalName: business.legalName,
      address: business.address,
      gstin: business.gstin,
      state: business.state,
      stateCode: business.stateCode,
      phone: business.phone,
      email: business.email,
      website: business.website,
    },
    customer: data.customer,
    deliveryAddress,
    shipment,
    payment,
    shippingCharge: data.shippingCharge,
    items: items.map((item) => ({
      name: item.name,
      itemCode: item.itemCode,
      barcode: item.barcode,
      qty: item.qty,
      unit: item.unit,
      declaredValue: item.declaredValue,
    })),
  };

  return (
    <article
      className="invoice-sheet"
      style={{
        background: "#ffffff",
        color: INK,
        width: "210mm",
        minHeight: "297mm",
        margin: "0 auto",
        padding: "10mm 10mm 12mm",
        fontFamily: "var(--font-body, system-ui, sans-serif)",
        fontSize: "10px",
        boxSizing: "border-box",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: "10mm", alignItems: "flex-start" }}>
        <div style={{ width: "78mm" }}>
          <img
            src={business.logo}
            alt={`${business.name} and ${business.legalName}`}
            style={{ display: "block", width: "100%", height: "auto" }}
          />
          <p style={{ margin: "4px 0 0", fontSize: "8px", lineHeight: 1.5 }}>
            <b style={{ textTransform: "uppercase" }}>{business.name}</b>
            <br />
            {business.address}
            <br />
            GSTIN: <b>{dash(business.gstin)}</b>
            <br />
            State: {dash(business.state)} · State Code: {dash(business.stateCode)}
            <br />
            Ph: {dash(business.phone)} · {business.email}
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p style={{ margin: 0, fontSize: "17px", fontWeight: 800, letterSpacing: "0.2em", color: MAROON }}>SHIPPING INVOICE</p>
          <p style={{ margin: "4px 0 0", fontSize: "9px", lineHeight: 1.6 }}>
            Order No: <b>{data.orderNo}</b>
            <br />
            Shipping Ref: <b>{data.shippingRef}</b>
            <br />
            Generated: {dateOnly}
          </p>
        </div>
      </div>

      <div style={{ borderTop: `2px solid ${MAROON}`, margin: "8px 0" }} />

      {/* Delivery address — the part the courier reads */}
      <div style={{ ...cell, padding: "8px 10px" }}>
        <p style={{ ...label, color: MAROON, fontSize: "8.5px" }}>Deliver to</p>
        <p style={{ margin: "3px 0 0", fontSize: "14px", fontWeight: 800, lineHeight: 1.35 }}>{dash(deliveryAddress?.name || data.customer.name)}</p>
        <p style={{ margin: "3px 0 0", fontSize: "11px", lineHeight: 1.6 }}>
          {[deliveryAddress?.line1, deliveryAddress?.line2].filter(Boolean).join(", ")}
          <br />
          {[deliveryAddress?.city, deliveryAddress?.state].filter(Boolean).join(", ")}
          <br />
          PIN Code: <b>{dash(deliveryAddress?.pincode)}</b>
        </p>
        <p style={{ margin: "4px 0 0", fontSize: "11px" }}>
          Mobile: <b>{dash(deliveryAddress?.phone || data.customer.mobile)}</b>
        </p>
      </div>

      <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
        <div style={{ ...cell, flex: 1 }}>
          <p style={label}>Shipment information</p>
          <div style={{ marginTop: "2px", fontSize: "9.5px" }}>
            <Field name="Sales order no" value={shipment.salesOrderNo} />
            <Field name="Shipment no" value={dash(shipment.shipmentNo)} />
            <Field name="Courier" value={dash(shipment.courierName)} />
            <Field name="AWB no" value={dash(shipment.awbNo)} />
            <Field name="Tracking ID" value={dash(shipment.trackingId)} />
            <Field name="Handover to" value={dash(shipment.handoverTo)} />
            <Field name="Origin" value={dash(shipment.origin)} />
            <Field name="Destination" value={dash(shipment.destination)} />
          </div>
        </div>
        <div style={{ ...cell, flex: 1 }}>
          <p style={label}>Payment information</p>
          <div style={{ marginTop: "2px", fontSize: "9.5px" }}>
            <Field name="Payment type" value={payment.type} />
            <Field name="COD collect amount" value={money(payment.codCollect)} />
            <Field name="Prepaid amount" value={money(payment.prepaid)} />
            <Field name="Total declared value" value={money(payment.declaredValue)} />
          </div>
          <p style={{ margin: "6px 0 0", fontSize: "7.5px", color: MUTED, lineHeight: 1.5 }}>
            No payment QR code is printed because no verified payment QR exists for this shipment.
          </p>
        </div>
      </div>

      {/* Products */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "8px", fontSize: "9px" }}>
        <thead>
          <tr>
            <th style={{ ...th, width: "5%" }}>#</th>
            <th style={th}>Product name</th>
            <th style={{ ...th, width: "15%" }}>Item code</th>
            <th style={{ ...th, width: "15%" }}>Barcode</th>
            <th style={{ ...th, width: "7%" }}>Qty</th>
            <th style={{ ...th, width: "7%" }}>Unit</th>
            <th style={{ ...th, width: "12%" }}>Declared value</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item.barcode ?? item.name}-${index}`}>
              <td style={{ ...cell, textAlign: "center" }}>{index + 1}</td>
              <td style={cell}>{item.name}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace" }}>{dash(item.itemCode)}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace" }}>{dash(item.barcode)}</td>
              <td style={{ ...cell, textAlign: "right" }}>{item.qty}</td>
              <td style={{ ...cell, textAlign: "center" }}>{dash(item.unit)}</td>
              <td style={{ ...cell, textAlign: "right" }}>{money(item.declaredValue)}</td>
            </tr>
          ))}
          <tr style={{ fontWeight: 800, background: "#f7f2f3" }}>
            <td style={cell} colSpan={6}>
              Total declared value
            </td>
            <td style={{ ...cell, textAlign: "right" }}>{money(payment.declaredValue)}</td>
          </tr>
        </tbody>
      </table>

      {/* Shipping charges — separate table on the same column grid */}
      <ShippingChargesTable amount={data.shippingCharge} cell={cell} variant="shipping" />

      {/* AWB barcode */}
      <div style={{ marginTop: "12px", display: "flex", gap: "10px", alignItems: "flex-end", justifyContent: "space-between" }}>
        <div>
          <p style={{ ...label, marginBottom: "4px" }}>AWB barcode</p>
          {shipment.awbNo ? (
            <Barcode value={shipment.awbNo} height={56} moduleWidth={1.4} />
          ) : (
            <p style={{ margin: 0, fontSize: "9px", color: "#a33" }}>AWB not assigned yet. Print this after the courier assigns an AWB.</p>
          )}
        </div>
        <div style={{ textAlign: "right", fontSize: "9px", lineHeight: 1.6 }}>
          <p style={{ ...label }}>Courier</p>
          <p style={{ margin: 0, fontWeight: 700, fontSize: "11px" }}>{dash(shipment.courierName)}</p>
        </div>
      </div>

      {/* Invoice barcode — full invoice payload, centred at the bottom */}
      <InvoiceBarcodeBlock payload={qrPayload} reference={data.shippingRef} />

      <div
        style={{
          marginTop: "12px",
          borderTop: `1px solid ${LINE}`,
          paddingTop: "6px",
          display: "flex",
          justifyContent: "space-between",
          gap: "10mm",
          fontSize: "8px",
          color: "#3d3842",
        }}
      >
        <p style={{ margin: 0, lineHeight: 1.6 }}>
          <b style={{ color: MAROON }}>{business.name}</b> by {business.legalName} · {business.website} · Phone: {dash(business.phone)} · {business.email}
          <br />
          {business.address}
        </p>
        <div style={{ textAlign: "right" }}>
          <p style={{ margin: 0, fontWeight: 700 }}>For {business.legalName}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/signature.png" alt="Authorised signature" style={{ display: "block", height: "14mm", width: "auto", margin: "0 0 0 auto" }} />
          <p style={{ margin: 0, borderTop: `1px solid ${INK}`, paddingTop: "2px" }}>Authorised signatory</p>
        </div>
      </div>
    </article>
  );
}
