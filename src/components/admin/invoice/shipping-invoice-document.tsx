import { Barcode } from "@/components/ui/barcode";
import { formatINR } from "@/lib/utils";
import type { ShippingInvoiceData } from "@/lib/invoice/build";

const INK = "#000000";
const LINE = "#000000";

const dash = (v?: string | null) => (v && String(v).trim() ? String(v) : "—");
const money = (n: number) =>
  Math.round((Number.isFinite(n) ? n : 0) * 100) % 100 === 0 ? formatINR(n) : formatINR(n, { decimals: 2 });

const bolder: React.CSSProperties = { fontWeight: 900, color: INK };
const strong: React.CSSProperties = { fontWeight: 800, color: INK };
const fieldLabel: React.CSSProperties = {
  fontSize: "7px",
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: INK,
  margin: 0,
  fontWeight: 800,
  whiteSpace: "nowrap",
};

function Field({ name, value }: { name: string; value: React.ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", lineHeight: 1.6 }}>
      <span style={{ ...strong, fontSize: "8px", whiteSpace: "nowrap" }}>{name}</span>
      <span style={{ ...bolder, fontSize: "8.5px", textAlign: "right" }}>{value}</span>
    </div>
  );
}

export function ShippingInvoiceDocument({ data }: { data: ShippingInvoiceData }) {
  const { business, deliveryAddress, shipment, payment } = data;
  const pkg = shipment.package;
  const hasDims = pkg && [pkg.length, pkg.breadth, pkg.height].some((v) => v != null);
  const dimensions = hasDims
    ? `${pkg!.length ?? "—"}x${pkg!.breadth ?? "—"}x${pkg!.height ?? "—"}`
    : "—";
  const weight = pkg?.weight != null ? `${Number(pkg.weight.toFixed(1))} kg` : "—";
  const customerName = deliveryAddress?.name || data.customer.name;
  const customerMobile = deliveryAddress?.phone || data.customer.mobile;
  const addressLines = [deliveryAddress?.line1, deliveryAddress?.line2].filter(Boolean).join(", ");
  const cityState = [deliveryAddress?.city, deliveryAddress?.state].filter(Boolean).join(", ");
  const pinCountry = [deliveryAddress?.pincode, deliveryAddress?.country || "India"].filter(Boolean).join(" ");
  const serviceLine = [
    shipment.pickupRequested ? "Instant pickup" : null,
    dash(shipment.courierName),
  ]
    .filter(Boolean)
    .join(" - ");

  return (
    <article
      className="shipping-invoice-sheet"
      style={{
        background: "#ffffff",
        color: INK,
        width: "200mm",
        minHeight: "112mm",
        margin: "0 auto",
        padding: "3mm",
        fontFamily: "var(--font-body, system-ui, sans-serif)",
        fontSize: "9px",
        fontWeight: 700,
        boxSizing: "border-box",
        border: `1.5px solid ${LINE}`,
      }}
    >
      {/* Top strip: Shiprocket repeated horizontally */}
      <div style={{ overflow: "hidden", whiteSpace: "nowrap", lineHeight: 1.2, marginBottom: "1.5mm" }}>
        <span style={{ ...bolder, fontSize: "8px", letterSpacing: "0.35em" }}>
          {Array.from({ length: 40 }, () => "Shiprocket").join("   •   ")}
        </span>
      </div>

      <div style={{ borderTop: `1.5px solid ${INK}`, paddingTop: "2mm" }}>
        <div style={{ display: "flex", gap: "4mm" }}>
          {/* LEFT COLUMN — Ship To + Shipping Details */}
          <div style={{ flex: "1.15 1 0", minWidth: 0 }}>
            <p style={{ ...fieldLabel, fontSize: "9px" }}>Ship To</p>
            <p style={{ ...bolder, margin: "1.5px 0 0", fontSize: "11.5px", lineHeight: 1.3 }}>{dash(customerName)}</p>
            <p style={{ ...bolder, margin: "1.5px 0 0", fontSize: "9px", lineHeight: 1.5 }}>
              {addressLines && <>{addressLines}<br /></>}
              {cityState && <>{cityState}<br /></>}
              {pinCountry}
              <br />
              Ph: {dash(customerMobile)}
            </p>

            <div style={{ borderTop: `1px solid ${INK}`, margin: "2.5mm 0 0", paddingTop: "2mm" }}>
              <p style={{ ...fieldLabel, fontSize: "9px" }}>Shipping Details</p>
              <div style={{ marginTop: "1.5px", fontSize: "8px" }}>
                <Field name="Dimensions:" value={dimensions} />
                <Field name="Payment:" value={payment.type} />
                <Field name="Order Total:" value={money(payment.declaredValue)} />
                <Field name="Weight:" value={weight} />
                <Field name="EWaybill No:" value="—" />
                <Field name="Routing code:" value={dash(shipment.routingCode)} />
                <Field name="RTO Routing code:" value={dash(shipment.rtoRoutingCode)} />
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN — courier service + AWB barcode */}
          <div style={{ flex: "1 1 0", minWidth: 0, textAlign: "right" }}>
            <p style={{ ...strong, margin: 0, fontSize: "9px" }}>{serviceLine}</p>
            <p style={{ ...bolder, margin: "1px 0 1.5mm", fontSize: "11px" }}>AWB: {dash(shipment.awbNo)}</p>
            {shipment.awbNo ? (
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <Barcode value={shipment.awbNo} height={64} moduleWidth={1.7} showText={false} />
              </div>
            ) : (
              <p style={{ ...strong, margin: 0, fontSize: "9px" }}>AWB not assigned yet</p>
            )}
          </div>
        </div>

        {/* Bottom strip */}
        <div
          style={{
            borderTop: `1.5px solid ${INK}`,
            marginTop: "2.5mm",
            paddingTop: "2mm",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: "4mm",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <p style={{ ...fieldLabel, marginBottom: "1px" }}>Shipped By (if undelivered, return to)</p>
            <p style={{ ...bolder, margin: 0, fontSize: "11px", letterSpacing: "0.05em" }}>
              {business.legalName.toUpperCase()}
            </p>
            <p style={{ ...strong, margin: "1.5px 0 0", fontSize: "7.5px", lineHeight: 1.5 }}>{business.address}</p>
            <p style={{ ...bolder, margin: "1.5px 0 0", fontSize: "8.5px" }}>Ph: {business.phone || "9945158629"}</p>
          </div>
          <p style={{ ...bolder, margin: 0, fontSize: "10px", whiteSpace: "nowrap" }}>Order#: {data.orderNo}</p>
        </div>
      </div>
    </article>
  );
}
