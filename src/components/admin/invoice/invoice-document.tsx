import { Barcode } from "@/components/ui/barcode";
import { formatINR } from "@/lib/utils";
import type { InvoiceSnapshot } from "@/lib/invoice/build";
import type { Address } from "@/domain/types";

const MAROON = "#7a1e2b";
const INK = "#1f1b24";
const MUTED = "#6b6672";
const LINE = "#e6e0e2";

/** Whole rupees print without paise; amounts with paise keep both decimals so totals reconcile. */
const money = (n: number) => (Math.round(n * 100) % 100 === 0 ? formatINR(n) : formatINR(n, { decimals: 2 }));
const money2 = (n: number) => formatINR(n, { decimals: 2 });

const addressText = (a?: Address | null) =>
  a ? [a.name, a.line1, a.line2, a.city, a.state, a.pincode].map((v) => (v ?? "").trim().toLowerCase()).join("|") : "";
const dateOnly = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const dateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null;

function AddressBlock({ address }: { address: Address | null }) {
  if (!address) return <p style={{ margin: 0, color: MUTED }}>—</p>;
  return (
    <p style={{ margin: 0, lineHeight: 1.45 }}>
      {[address.name, address.line1, address.line2, [address.city, address.state].filter(Boolean).join(", "), address.pincode]
        .filter(Boolean)
        .map((part, i) => (
          <span key={i}>
            {part}
            <br />
          </span>
        ))}
      {address.phone ? <>Ph: {address.phone}</> : null}
    </p>
  );
}

const label: React.CSSProperties = {
  fontSize: "8px",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: MUTED,
  margin: 0,
  fontWeight: 600,
};

const sectionRule: React.CSSProperties = {
  borderTop: `1px dashed ${LINE}`,
  margin: "8px 0",
};

const row = (l: string, v: React.ReactNode) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", lineHeight: 1.5 }}>
    <span style={{ color: MUTED }}>{l}</span>
    <span style={{ textAlign: "right", wordBreak: "break-word", overflowWrap: "anywhere", minWidth: 0 }}>{v}</span>
  </div>
);

export function InvoiceDocument({ snapshot }: { snapshot: InvoiceSnapshot }) {
  const { business, customer, items, totals, payment, tax } = snapshot;
  const billingDiffers = !!snapshot.billingAddress && addressText(snapshot.billingAddress) !== addressText(snapshot.shippingAddress);

  return (
    <article className="invoice-sheet" style={{ background: "#fffefb", color: INK, width: "80mm", margin: "0 auto", padding: "6mm 5mm", fontFamily: "var(--font-body, system-ui, sans-serif)", fontSize: "10px", boxSizing: "border-box" }}>
      {/* Logo */}
      <div style={{ textAlign: "center" }}>
        <img src={business.logo} alt={`${business.name} and ${business.legalName}`} style={{ display: "block", width: "100%", maxWidth: "100%", height: "auto" }} />
      </div>

      <p style={{ textAlign: "center", margin: "6px 0 0", fontSize: "11px", fontWeight: 700, letterSpacing: "0.22em", color: MAROON }}>
        TAX INVOICE
      </p>
      <div style={{ borderTop: `1px solid ${MAROON}`, margin: "6px 0 8px" }} />

      {/* Business */}
      <div style={{ textAlign: "center", lineHeight: 1.5 }}>
        <p style={{ margin: 0, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>{business.name}</p>
        <p style={{ margin: 0, fontSize: "9px", color: MUTED }}>by {business.legalName}</p>
        <p style={{ margin: "2px 0 0", fontSize: "9px" }}>{business.address}</p>
        <p style={{ margin: 0, fontSize: "9px" }}>
          Ph: {business.phone} · {business.email}
        </p>
        <p style={{ margin: 0, fontSize: "9px" }}>{business.website}</p>
        {business.gstin ? <p style={{ margin: 0, fontSize: "9px" }}>GSTIN: {business.gstin}</p> : null}
      </div>

      <div style={sectionRule} />

      {/* Invoice / order information */}
      <div style={{ fontSize: "9px" }}>
        {row("Invoice No", <b>{snapshot.invoiceNo}</b>)}
        {row("Invoice Date", dateOnly(snapshot.invoiceDate))}
        {row("Order No", snapshot.orderNo)}
        {row("Order Date", dateOnly(snapshot.orderDate))}
        {row("Payment", `${payment.status} · ${payment.mode}`)}
        {payment.transactionId ? row("Txn Ref", <span style={{ fontFamily: "ui-monospace, monospace", fontSize: "8px" }}>{payment.transactionId}</span>) : null}
      </div>

      <div style={sectionRule} />

      {/* Customer */}
      <div>
        <p style={label}>Billed to</p>
        <p style={{ margin: "2px 0 0", fontWeight: 600 }}>{customer.name || "—"}</p>
        {customer.mobile ? <p style={{ margin: 0 }}>{customer.mobile}</p> : null}
        {customer.email ? <p style={{ margin: 0, wordBreak: "break-word" }}>{customer.email}</p> : null}
        {customer.customerId ? <p style={{ margin: 0, color: MUTED }}>Customer ID: {customer.customerId}</p> : null}
        {customer.barcode ? (
          <div style={{ marginTop: "4px" }}>
            <p style={label}>Customer barcode</p>
            <Barcode value={customer.barcode} height={28} moduleWidth={0.9} />
          </div>
        ) : null}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "6px", marginTop: "6px", fontSize: "9px" }}>
        <div>
          <p style={label}>Shipping address</p>
          <AddressBlock address={snapshot.shippingAddress} />
        </div>
        {billingDiffers ? (
          <div>
            <p style={label}>Billing address</p>
            <AddressBlock address={snapshot.billingAddress} />
          </div>
        ) : null}
      </div>

      <div style={sectionRule} />

      {/* Items */}
      <p style={{ ...label, marginBottom: "4px" }}>Items ({items.length})</p>
      <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
        {items.map((item, index) => (
          <div key={`${item.itemCode ?? item.name}-${index}`} style={{ border: `1px solid ${LINE}`, borderRadius: "2px", padding: "5px 6px", breakInside: "avoid", pageBreakInside: "avoid" }}>
            <p style={{ margin: 0, fontWeight: 600, lineHeight: 1.35, textTransform: "uppercase", fontSize: "9.5px" }}>{item.name}</p>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "6px", fontSize: "9px", marginTop: "2px" }}>
              <span style={{ color: MUTED }}>
                Item Code: <span style={{ fontFamily: "ui-monospace, monospace", color: INK }}>{item.itemCode ?? "—"}</span>
              </span>
              {item.hsnCode ? <span style={{ color: MUTED }}>HSN {item.hsnCode}</span> : null}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "6px", fontSize: "9px", marginTop: "1px" }}>
              <span>
                {item.qty} {item.unit ?? ""} × {money(item.rate)}
              </span>
              <span style={{ fontWeight: 600 }}>{money(item.amount)}</span>
            </div>
            <p style={{ margin: "1px 0 0", fontSize: "8px", color: MUTED }}>
              GST {item.gstPercent}% included ({money2(item.gstIncluded)})
            </p>
            <div style={{ marginTop: "4px", display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {item.barcodes.length ? (
                item.barcodes.map((b) => <Barcode key={b.barcode} value={b.barcode} height={26} moduleWidth={0.85} />)
              ) : (
                <span style={{ fontSize: "8px", color: "#a33" }}>Barcode not available</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div style={sectionRule} />

      {/* Totals */}
      <div style={{ fontSize: "10px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
          <span>Subtotal</span>
          <span>{money(totals.subTotal)}</span>
        </div>
        <div style={{ textAlign: "right", fontSize: "8.5px", color: MUTED, lineHeight: 1.4 }}>
          (Includes GST {money2(totals.gstTotal)})
        </div>
        {totals.discountTotal > 0 ? (
          <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginTop: "2px" }}>
            <span>Discount</span>
            <span>− {money(totals.discountTotal)}</span>
          </div>
        ) : null}
        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginTop: "2px" }}>
          <span>Shipping</span>
          <span>{money(totals.shippingCharge)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginTop: "4px", paddingTop: "4px", borderTop: `1px solid ${INK}`, fontWeight: 700, fontSize: "11px" }}>
          <span>Total</span>
          <span>{money(totals.netAmount)}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginTop: "2px", fontSize: "9px" }}>
          <span style={{ color: MUTED }}>Amount paid</span>
          <span>{money(totals.amountPaid)}</span>
        </div>
        {totals.balanceDue > 0 ? (
          <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", fontSize: "9px", fontWeight: 600 }}>
            <span>Balance due</span>
            <span>{money(totals.balanceDue)}</span>
          </div>
        ) : null}
      </div>

      {/* GST breakdown (informational; already inside the prices) */}
      {tax.groups.length ? (
        <div style={{ marginTop: "6px", fontSize: "8px", color: "#4b4550", lineHeight: 1.45 }}>
          <p style={{ ...label, marginBottom: "2px" }}>GST summary (included)</p>
          {tax.groups.map((g) => (
            <div key={g.rate}>
              @{g.rate}%: on {money(g.taxableValue)} — GST {money2(g.gst)}
              {tax.intraState ? ` (CGST ${money2(g.cgst)} + SGST ${money2(g.sgst)})` : ` (IGST ${money2(g.igst)})`}
            </div>
          ))}
        </div>
      ) : null}

      <div style={sectionRule} />

      {/* Payment */}
      <div style={{ fontSize: "9px" }}>
        <p style={label}>Payment</p>
        {row("Status", <b>{payment.status}</b>)}
        {row("Method", payment.gateway ? `${payment.mode} · ${payment.gateway}` : payment.mode)}
        {payment.transactionId ? row("Transaction", <span style={{ fontFamily: "ui-monospace, monospace", fontSize: "8px" }}>{payment.transactionId}</span>) : null}
        {row("Amount received", money(payment.amountReceived))}
        {dateTime(payment.paidAt) ? row("Paid on", dateTime(payment.paidAt)) : null}
      </div>

      <div style={sectionRule} />

      {/* Footer */}
      <div style={{ textAlign: "center", fontSize: "8.5px", lineHeight: 1.55, color: "#3d3842" }}>
        <p style={{ margin: 0, fontWeight: 600, color: MAROON }}>Thank you for shopping with {business.name}!</p>
        <p style={{ margin: "3px 0 0" }}>
          Phone: {business.phone}
          <br />
          Email: {business.email}
          <br />
          Website: {business.website}
        </p>
        <p style={{ margin: "3px 0 0" }}>{business.address}</p>
      </div>
    </article>
  );
}
