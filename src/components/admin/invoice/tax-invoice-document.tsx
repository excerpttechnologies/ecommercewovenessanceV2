import { Barcode } from "@/components/ui/barcode";
import { formatINR } from "@/lib/utils";
import type { InvoiceSnapshot } from "@/lib/invoice/build";
import type { Address } from "@/domain/types";

const MAROON = "#7a1e2b";
const INK = "#1f1b24";
const MUTED = "#6b6672";
const LINE = "#d9d2d5";

const money = (n: number) =>
  Math.round((Number.isFinite(n) ? n : 0) * 100) % 100 === 0 ? formatINR(n) : formatINR(n, { decimals: 2 });
const money2 = (n: number) => formatINR(n, { decimals: 2 });
const dash = (v?: string | null) => (v && String(v).trim() ? String(v) : "—");

const dateOnly = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const dateTime = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

const cell: React.CSSProperties = { border: `1px solid ${LINE}`, padding: "4px 5px", verticalAlign: "top" };
const th: React.CSSProperties = {
  ...cell,
  background: "#f7f2f3",
  fontSize: "7.5px",
  letterSpacing: "0.04em",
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

function PartyBlock({ heading, address, extra }: { heading: string; address: Address | null; extra?: React.ReactNode }) {
  return (
    <div style={{ ...cell, flex: 1 }}>
      <p style={{ ...label, color: MAROON }}>{heading}</p>
      {address ? (
        <div style={{ marginTop: "2px", lineHeight: 1.5 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>{dash(address.name)}</p>
          <p style={{ margin: 0 }}>{[address.line1, address.line2].filter(Boolean).join(", ")}</p>
          <p style={{ margin: 0 }}>
            {[address.city, address.state, address.pincode].filter(Boolean).join(", ")}
          </p>
          <p style={{ margin: 0 }}>Mobile: {dash(address.phone)}</p>
          {extra}
        </div>
      ) : (
        <p style={{ margin: "2px 0 0", color: MUTED }}>—</p>
      )}
    </div>
  );
}

export function TaxInvoiceDocument({ snapshot }: { snapshot: InvoiceSnapshot }) {
  const { business, customer, items, totals, payment, tax } = snapshot;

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
        fontSize: "9.5px",
        boxSizing: "border-box",
        position: "relative",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", gap: "10mm", alignItems: "flex-start" }}>
        <div style={{ width: "78mm" }}>
          <img src={business.logo} alt={`${business.name} and ${business.legalName}`} style={{ display: "block", width: "100%", height: "auto" }} />
          <p style={{ margin: "4px 0 0", fontSize: "8.5px", lineHeight: 1.5 }}>
            <b style={{ textTransform: "uppercase", letterSpacing: "0.1em" }}>{business.name}</b>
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
          <p style={{ margin: 0, fontSize: "17px", fontWeight: 800, letterSpacing: "0.22em", color: MAROON }}>TAX INVOICE</p>
          <p style={{ margin: "1px 0 6px", fontSize: "7.5px", letterSpacing: "0.14em", textTransform: "uppercase", color: MUTED }}>
            Original for recipient
          </p>
          <table style={{ borderCollapse: "collapse", marginLeft: "auto", fontSize: "8.5px" }}>
            <tbody>
              <tr>
                <td style={{ ...cell, background: "#f7f2f3", fontWeight: 700 }}>Invoice No</td>
                <td style={{ ...cell, fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>{snapshot.invoiceNo}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: "#f7f2f3", fontWeight: 700 }}>Invoice Date</td>
                <td style={cell}>{dateTime(snapshot.invoiceDate)}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: "#f7f2f3", fontWeight: 700 }}>Order No</td>
                <td style={cell}>{snapshot.orderNo}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: "#f7f2f3", fontWeight: 700 }}>Order Date</td>
                <td style={cell}>{dateOnly(snapshot.orderDate)}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: "#f7f2f3", fontWeight: 700 }}>Payment</td>
                <td style={cell}>
                  {payment.status} · {payment.kind}
                </td>
              </tr>
              <tr>
                <td style={{ ...cell, background: "#f7f2f3", fontWeight: 700 }}>Shipment No</td>
                <td style={cell}>{dash(snapshot.shipment?.shipmentNo)}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: "#f7f2f3", fontWeight: 700 }}>AWB No</td>
                <td style={{ ...cell, fontFamily: "ui-monospace, monospace" }}>{dash(snapshot.shipment?.awbNo)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ borderTop: `2px solid ${MAROON}`, margin: "7px 0 8px" }} />

      {/* Receiver blocks */}
      <div style={{ display: "flex", gap: "8px" }}>
        <PartyBlock
          heading="Details of receiver (billed to)"
          address={snapshot.billingAddress}
          extra={<p style={{ margin: 0 }}>Customer ID: {dash(customer.customerId)}</p>}
        />
        <PartyBlock
          heading="Details of receiver (ship to)"
          address={snapshot.shippingAddress}
          extra={<p style={{ margin: 0 }}>Place of supply: {dash(snapshot.placeOfSupply)}</p>}
        />
      </div>

      {/* Items */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "8px", fontSize: "8px" }}>
        <thead>
          <tr>
            <th style={{ ...th, width: "4%" }}>Sl</th>
            <th style={{ ...th, width: "13%" }}>Item Code</th>
            <th style={{ ...th, width: "12%" }}>Barcode</th>
            <th style={{ ...th, width: "24%" }}>Description</th>
            <th style={{ ...th, width: "7%" }}>HSN</th>
            <th style={{ ...th, width: "7%" }}>MRP</th>
            <th style={{ ...th, width: "5%" }}>Qty</th>
            <th style={{ ...th, width: "5%" }}>Unit</th>
            <th style={{ ...th, width: "8%" }}>Rate</th>
            <th style={{ ...th, width: "8%" }}>Amount</th>
            <th style={{ ...th, width: "7%" }}>Disc.</th>
            <th style={{ ...th, width: "8%" }}>Taxable</th>
            <th style={{ ...th, width: "9%" }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item.itemCode ?? item.name}-${index}`} style={{ breakInside: "avoid", pageBreakInside: "avoid" }}>
              <td style={{ ...cell, textAlign: "center" }}>{index + 1}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace" }}>{dash(item.itemCode)}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace", fontSize: "7.5px" }}>
                {item.barcodes.length ? item.barcodes.map((b) => b.barcode).join(", ") : <span style={{ color: "#a33" }}>missing</span>}
              </td>
              <td style={cell}>{item.name}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace" }}>{dash(item.hsnCode)}</td>
              <td style={{ ...cell, textAlign: "right" }}>{item.mrp ? money(item.mrp) : "—"}</td>
              <td style={{ ...cell, textAlign: "right" }}>{item.qty}</td>
              <td style={{ ...cell, textAlign: "center" }}>{dash(item.unit)}</td>
              <td style={{ ...cell, textAlign: "right" }}>{money2(item.rate)}</td>
              <td style={{ ...cell, textAlign: "right" }}>{money2(item.grossAmount)}</td>
              <td style={{ ...cell, textAlign: "right" }}>{item.discount ? money2(item.discount) : "—"}</td>
              <td style={{ ...cell, textAlign: "right" }}>{money2(item.taxableValue)}</td>
              <td style={{ ...cell, textAlign: "right", fontWeight: 600 }}>{money2(item.totalAmount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Tax table */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "8px", fontSize: "8px" }}>
        <thead>
          <tr>
            <th style={{ ...th, width: "6%" }}>Sl</th>
            <th style={{ ...th }}>Taxable Value</th>
            <th style={{ ...th }}>CGST %</th>
            <th style={{ ...th }}>CGST Amt</th>
            <th style={{ ...th }}>SGST/UTGST %</th>
            <th style={{ ...th }}>SGST/UTGST Amt</th>
            <th style={{ ...th }}>IGST %</th>
            <th style={{ ...th }}>IGST Amt</th>
          </tr>
        </thead>
        <tbody>
          {tax.groups.length ? (
            tax.groups.map((group, index) => (
              <tr key={group.rate}>
                <td style={{ ...cell, textAlign: "center" }}>{index + 1}</td>
                <td style={{ ...cell, textAlign: "right" }}>{money2(group.taxableValue)}</td>
                <td style={{ ...cell, textAlign: "right" }}>{tax.intraState ? `${group.rate / 2}%` : "0%"}</td>
                <td style={{ ...cell, textAlign: "right" }}>{money2(group.cgst)}</td>
                <td style={{ ...cell, textAlign: "right" }}>{tax.intraState ? `${group.rate / 2}%` : "0%"}</td>
                <td style={{ ...cell, textAlign: "right" }}>{money2(group.sgst)}</td>
                <td style={{ ...cell, textAlign: "right" }}>{tax.intraState ? "0%" : `${group.rate}%`}</td>
                <td style={{ ...cell, textAlign: "right" }}>{money2(group.igst)}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td style={{ ...cell, textAlign: "center" }}>—</td>
              <td style={cell} colSpan={7}>
                No GST recorded on this order.
              </td>
            </tr>
          )}
          <tr style={{ fontWeight: 700, background: "#f7f2f3" }}>
            <td style={{ ...cell, textAlign: "center" }}>Total</td>
            <td style={{ ...cell, textAlign: "right" }}>{money2(totals.taxableValue)}</td>
            <td style={cell} colSpan={1} />
            <td style={{ ...cell, textAlign: "right" }}>{money2(totals.cgst)}</td>
            <td style={cell} />
            <td style={{ ...cell, textAlign: "right" }}>{money2(totals.sgst)}</td>
            <td style={cell} />
            <td style={{ ...cell, textAlign: "right" }}>{money2(totals.igst)}</td>
          </tr>
        </tbody>
      </table>

      {/* Amounts */}
      <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
        <div style={{ ...cell, flex: 1 }}>
          <p style={label}>Payment</p>
          <p style={{ margin: "2px 0 0", lineHeight: 1.6 }}>
            Mode: <b>{payment.mode}</b> · Status: <b>{payment.status}</b>
            {payment.transactionId ? (
              <>
                <br />
                Transaction: <span style={{ fontFamily: "ui-monospace, monospace" }}>{payment.transactionId}</span>
              </>
            ) : null}
            {payment.paidAt ? (
              <>
                <br />
                Paid on: {dateTime(payment.paidAt)}
              </>
            ) : null}
          </p>
          <p style={{ margin: "6px 0 0", fontSize: "7.5px", color: MUTED, lineHeight: 1.5 }}>
            Prices include GST. The tax table shows the GST already contained in these amounts; it is not added again.
          </p>
        </div>
        <table style={{ borderCollapse: "collapse", minWidth: "78mm", fontSize: "8.5px" }}>
          <tbody>
            {[
              ["Total product amount", money2(totals.subTotal)],
              ["Product discount", totals.lineDiscount ? `− ${money2(totals.lineDiscount)}` : money2(0)],
              ["Bill discount", totals.billDiscount ? `− ${money2(totals.billDiscount)}` : money2(0)],
              ["Taxable value", money2(totals.taxableValue)],
              ["CGST", money2(totals.cgst)],
              ["SGST / UTGST", money2(totals.sgst)],
              ["IGST", money2(totals.igst)],
              ["Shipping charges", money2(totals.shippingCharge)],
              ["Round off", money2(totals.roundOff)],
            ].map(([name, value]) => (
              <tr key={name}>
                <td style={{ ...cell, color: MUTED }}>{name}</td>
                <td style={{ ...cell, textAlign: "right" }}>{value}</td>
              </tr>
            ))}
            <tr style={{ background: "#f7f2f3", fontWeight: 800 }}>
              <td style={cell}>Amount payable</td>
              <td style={{ ...cell, textAlign: "right" }}>{money(totals.netAmount)}</td>
            </tr>
            <tr>
              <td style={{ ...cell, color: MUTED }}>Advance received</td>
              <td style={{ ...cell, textAlign: "right" }}>{money2(totals.amountPaid)}</td>
            </tr>
            <tr style={{ fontWeight: 700 }}>
              <td style={cell}>{payment.kind === "COD" ? "To be collected (COD)" : "Balance due"}</td>
              <td style={{ ...cell, textAlign: "right" }}>{money2(payment.kind === "COD" ? totals.codCollect : totals.balanceDue)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Barcodes */}
      <div style={{ marginTop: "10px", display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "flex-end" }}>
        {items.flatMap((item) =>
          item.barcodes.map((b) => <Barcode key={`${item.itemCode}-${b.barcode}`} value={b.barcode} height={30} moduleWidth={1} />),
        )}
      </div>

      {/* Footer */}
      <div
        style={{
          marginTop: "10px",
          borderTop: `1px solid ${LINE}`,
          paddingTop: "6px",
          display: "flex",
          justifyContent: "space-between",
          gap: "10mm",
          fontSize: "7.5px",
          color: "#3d3842",
        }}
      >
        <p style={{ margin: 0, lineHeight: 1.6 }}>
          <b style={{ color: MAROON }}>{business.name}</b> · {business.legalName}
          <br />
          {business.address}
          <br />
          Phone: {dash(business.phone)} · Email: {business.email} · {business.website}
        </p>
        <div style={{ textAlign: "right" }}>
          <p style={{ margin: 0, fontWeight: 700 }}>For {business.name}</p>
          <div style={{ height: "14mm" }} />
          <p style={{ margin: 0, borderTop: `1px solid ${INK}`, paddingTop: "2px" }}>Authorised signatory</p>
        </div>
      </div>
    </article>
  );
}
