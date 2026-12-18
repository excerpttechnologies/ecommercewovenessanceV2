import { formatINR } from "@/lib/utils";
import type { ShippingInvoiceData } from "@/lib/invoice/build";

const MAROON = "#7a1e2b";
const INK = "#1f1b24";
const MUTED = "#6b6672";
const LINE = "#d9d2d5";

const dash = (v?: string | null) => (v && String(v).trim() ? String(v) : "—");
const money = (n: number) =>
  Math.round((Number.isFinite(n) ? n : 0) * 100) % 100 === 0 ? formatINR(n) : formatINR(n, { decimals: 2 });

const cell: React.CSSProperties = { border: `1px solid ${LINE}`, padding: "3px 5px", verticalAlign: "top" };
const th: React.CSSProperties = {
  ...cell,
  background: "#f7f2f3",
  fontSize: "6.5px",
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: MAROON,
  fontWeight: 700,
  textAlign: "left",
  whiteSpace: "nowrap",
};
const label: React.CSSProperties = {
  fontSize: "6.5px",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: MUTED,
  margin: 0,
  fontWeight: 600,
};

function InfoField({ name, value }: { name: string; value: React.ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: "6px", lineHeight: 1.55 }}>
      <span style={{ color: MUTED }}>{name}</span>
      <span style={{ textAlign: "right", fontWeight: 600 }}>{value}</span>
    </div>
  );
}

export function ShippingInvoiceDocument({ data }: { data: ShippingInvoiceData }) {
  const { business, deliveryAddress, shipment, payment, items } = data;
  const orderDate = data.orderDate
    ? new Date(data.orderDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "—";
  const customerName = deliveryAddress?.name || data.customer.name;
  const customerMobile = deliveryAddress?.phone || data.customer.mobile;
  const addressLines = [deliveryAddress?.line1, deliveryAddress?.line2].filter(Boolean).join(", ");
  const cityLine = [deliveryAddress?.city, deliveryAddress?.state].filter(Boolean).join(", ");

  return (
    <article
      className="shipping-invoice-sheet"
      style={{
        background: "#ffffff",
        color: INK,
        width: "200mm",
        minHeight: "112mm",
        margin: "0 auto",
        padding: "4mm",
        fontFamily: "var(--font-body, system-ui, sans-serif)",
        fontSize: "8px",
        boxSizing: "border-box",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", gap: "6mm", alignItems: "flex-start" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "3mm", minWidth: 0 }}>
          <img
            src={business.logo}
            alt={business.name}
            style={{ display: "block", width: "20mm", height: "auto", flexShrink: 0 }}
          />
          <div style={{ lineHeight: 1.3 }}>
            <p style={{ margin: 0, fontSize: "9px", fontWeight: 800, color: MAROON }}>{business.name}</p>
            <p style={{ margin: 0, fontSize: "6.5px", color: MUTED }}>
              {business.name} by {business.legalName}
            </p>
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <p style={{ margin: 0, fontSize: "13px", fontWeight: 800, letterSpacing: "0.18em", color: MAROON }}>
            SHIPPING INVOICE
          </p>
          <p style={{ margin: "1.5px 0 0", fontSize: "6.5px", color: MUTED }}>
            Ref: <b style={{ color: INK }}>{data.shippingRef}</b>
          </p>
        </div>
      </div>

      <div style={{ borderTop: `1.5px solid ${MAROON}`, margin: "2.5mm 0" }} />

      {/* Deliver-to + invoice details */}
      <div style={{ display: "flex", gap: "3mm" }}>
        <div
          style={{
            ...cell,
            flex: "1.15 1 0",
            padding: "4px 6px",
            borderColor: MAROON,
          }}
        >
          <p style={{ ...label, color: MAROON, fontSize: "7px" }}>Deliver to</p>
          <p style={{ margin: "2px 0 0", fontSize: "9.5px", fontWeight: 800, lineHeight: 1.3 }}>{dash(customerName)}</p>
          <p style={{ margin: "1.5px 0 0", fontSize: "7.5px", lineHeight: 1.5 }}>
            {addressLines && <>{addressLines}<br /></>}
            {cityLine && <>{cityLine}<br /></>}
            PIN Code: <b>{dash(deliveryAddress?.pincode)}</b>
          </p>
          <p style={{ margin: "1.5px 0 0", fontSize: "7.5px" }}>
            Mobile: <b>{dash(customerMobile)}</b>
          </p>
        </div>

        <div style={{ ...cell, flex: "1 1 0", padding: "4px 6px" }}>
          <p style={label}>Invoice details</p>
          <div style={{ marginTop: "2px", fontSize: "7.5px" }}>
            <InfoField name="Order No" value={data.orderNo} />
            <InfoField name="Order Date" value={orderDate} />
            <InfoField name="Payment Type" value={payment.type} />
            <InfoField name="Payment Status" value={data.paymentStatus} />
            <InfoField name="Declared Value" value={money(payment.declaredValue)} />
            <InfoField name="AWB No" value={dash(shipment.awbNo)} />
          </div>
        </div>
      </div>

      {/* Products */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "2.5mm", fontSize: "7.5px" }}>
        <thead>
          <tr>
            <th style={{ ...th, width: "4%" }}>#</th>
            <th style={th}>Product name</th>
            <th style={{ ...th, width: "13%" }}>Item code</th>
            <th style={{ ...th, width: "14%" }}>Barcode</th>
            <th style={{ ...th, width: "6%" }}>Qty</th>
            <th style={{ ...th, width: "7%" }}>Unit</th>
            <th style={{ ...th, width: "11%" }}>Value</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item.barcode ?? item.name}-${index}`}>
              <td style={{ ...cell, textAlign: "center" }}>{index + 1}</td>
              <td style={cell}>{item.name}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace", fontSize: "6.5px" }}>{dash(item.itemCode)}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace", fontSize: "6.5px" }}>{dash(item.barcode)}</td>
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

      {/* Footer */}
      <div
        style={{
          marginTop: "2.5mm",
          borderTop: `1px solid ${LINE}`,
          paddingTop: "2mm",
          fontSize: "7px",
          color: "#3d3842",
          lineHeight: 1.5,
        }}
      >
        <p style={{ margin: 0 }}>
          <b style={{ color: MAROON }}>{business.name} by {business.legalName}</b> · {business.website} ·{" "}
          {business.phone || "9945158629"} · {business.email || "hello@wovenessence.in"}
        </p>
        <p style={{ margin: 0 }}>{business.address}</p>
      </div>
    </article>
  );
}
