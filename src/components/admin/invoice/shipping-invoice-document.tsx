import { formatINR } from "@/lib/utils";
import type { ShippingInvoiceData } from "@/lib/invoice/build";

const MAROON = "#7a1e2b";
const INK = "#1f1b24";
const MUTED = "#6b6672";
const LINE = "#d9d2d5";

const dash = (v?: string | null) => (v && String(v).trim() ? String(v) : "Not available");
const money = (n: number) =>
  Math.round((Number.isFinite(n) ? n : 0) * 100) % 100 === 0 ? formatINR(n) : formatINR(n, { decimals: 2 });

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
  const customerName = deliveryAddress?.name || data.customer.name;
  const customerMobile = deliveryAddress?.phone || data.customer.mobile;
  const customerAddress = [
    deliveryAddress?.line1,
    deliveryAddress?.line2,
    [deliveryAddress?.city, deliveryAddress?.state].filter(Boolean).join(", "),
    deliveryAddress?.pincode,
    deliveryAddress?.country,
  ]
    .filter(Boolean)
    .join(", ");
  const businessAddress = [
    business.address,
    business.state ? `${business.state}${business.stateCode ? ` - State Code: ${business.stateCode}` : ""}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <article
      className="shipping-invoice-sheet"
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
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", gap: "10mm", alignItems: "flex-start" }}>
        <div style={{ width: "80mm" }}>
          <img
            src={business.logo}
            alt={`${business.name} and ${business.legalName}`}
            style={{ display: "block", width: "100%", height: "auto" }}
          />
          <div style={{ marginTop: "4px", fontSize: "8px", lineHeight: 1.6, color: MUTED }}>
            <p style={{ margin: 0, fontWeight: 700, color: INK, fontSize: "9px" }}>{business.name.toUpperCase()}</p>
            <p style={{ margin: 0 }}>{businessAddress}</p>
            <p style={{ margin: 0 }}>
              GSTIN: <b>{dash(business.gstin)}</b>
              {business.state ? ` · State: ${business.state}` : ""}
            </p>
            <p style={{ margin: 0 }}>
              Phone: {dash(business.phone)} · {business.email}
            </p>
          </div>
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

      {/* Deliver to */}
      <div style={{ ...cell, padding: "8px 10px" }}>
        <p style={{ ...label, color: MAROON, fontSize: "8.5px" }}>Deliver to</p>
        <p style={{ margin: "3px 0 0", fontSize: "14px", fontWeight: 800, lineHeight: 1.35 }}>{dash(customerName)}</p>
        <p style={{ margin: "3px 0 0", fontSize: "11px", lineHeight: 1.6, fontWeight: 600 }}>
          {dash(customerAddress)}
        </p>
        <p style={{ margin: "4px 0 0", fontSize: "11px" }}>
          Mobile: <b>{dash(customerMobile)}</b>
        </p>
      </div>

      {/* Shipment + payment info */}
      <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
        <div style={{ ...cell, flex: 1 }}>
          <p style={label}>Shipment information</p>
          <div style={{ marginTop: "2px", fontSize: "9.5px" }}>
            <Field name="Sales order no" value={shipment.salesOrderNo} />
            <Field name="Shipment no" value={dash(shipment.shipmentNo)} />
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
        </div>
      </div>

      {/* Products */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "8px", fontSize: "9px" }}>
        <thead>
          <tr>
            <th style={{ ...th, width: "5%" }}>Sl. No.</th>
            <th style={th}>Product name</th>
            <th style={{ ...th, width: "13%" }}>Item code</th>
            <th style={{ ...th, width: "14%" }}>Barcode</th>
            <th style={{ ...th, width: "6%" }}>Qty</th>
            <th style={{ ...th, width: "6%" }}>Unit</th>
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

      {/* Shipping charges — separate row, SAC 996812 */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "6px", fontSize: "9px" }}>
        <tbody>
          <tr>
            <td style={{ ...cell, width: "18%", textAlign: "center", fontFamily: "ui-monospace, monospace" }}>996812</td>
            <td style={cell}>Shipping Charges</td>
            <td style={{ ...cell, width: "18%", textAlign: "right" }}>
              {money(data.shippingCharge)}
              <span style={{ display: "block", fontSize: "7px", color: MUTED, fontWeight: 400 }}>incl. GST</span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Footer */}
      <div style={{ marginTop: "auto", paddingTop: "14mm", textAlign: "center" }}>
        <p style={{ margin: 0, fontSize: "10px", letterSpacing: "0.14em", color: MUTED, fontWeight: 600 }}>
          THANK YOU FOR SHOPPING WITH US
        </p>
        <p style={{ margin: "3px 0 0", fontSize: "8px", color: MUTED }}>
          {business.name} by {business.legalName} · {business.website}
        </p>
      </div>
    </article>
  );
}
