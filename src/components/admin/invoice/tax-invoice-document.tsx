import { InvoiceBarcodeBlock } from "@/components/admin/invoice/invoice-barcode-block";
import { ShippingChargesTable } from "@/components/admin/invoice/shipping-charges-table";
import { lineTax, SHIPPING_GST_RATE } from "@/lib/invoice/calculate";
import { formatINR } from "@/lib/utils";
import type { InvoiceSnapshot } from "@/lib/invoice/build";
import type { Address } from "@/domain/types";

const BLACK = "#000000";
const WHITE = "#ffffff";

const safeNumber = (n: number) => (Number.isFinite(n) ? n : 0);
const money = (n: number) =>
  Math.round(safeNumber(n) * 100) % 100 === 0 ? formatINR(safeNumber(n)) : formatINR(safeNumber(n), { decimals: 2 });
const money2 = (n: number) => formatINR(safeNumber(n), { decimals: 2 });
const dash = (v?: string | null) => (v && String(v).trim() ? String(v) : "—");

const dateOnly = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const dateTime = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

const cell: React.CSSProperties = { border: `1px solid ${BLACK}`, padding: "3.5px 4px", verticalAlign: "top", color: BLACK };
const th: React.CSSProperties = {
  ...cell,
  background: WHITE,
  fontSize: "7.5px",
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  color: BLACK,
  fontWeight: 700,
};
const label: React.CSSProperties = {
  fontSize: "7.5px",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: BLACK,
  margin: 0,
  fontWeight: 700,
};

function PartyBlock({ heading, address, extra }: { heading: string; address: Address | null; extra?: React.ReactNode }) {
  return (
    <div style={{ ...cell, flex: 1 }}>
      <p style={label}>{heading}</p>
      {address ? (
        <div style={{ marginTop: "2px", lineHeight: 1.45 }}>
          <p style={{ margin: 0, fontWeight: 700 }}>{dash(address.name)}</p>
          <p style={{ margin: 0 }}>{[address.line1, address.line2].filter(Boolean).join(", ")}</p>
          <p style={{ margin: 0 }}>
            {[address.city, address.state, address.pincode].filter(Boolean).join(", ")}
          </p>
          <p style={{ margin: 0 }}>Mobile: {dash(address.phone)}</p>
          {extra}
        </div>
      ) : (
        <p style={{ margin: "2px 0 0", color: BLACK }}>—</p>
      )}
    </div>
  );
}

export function TaxInvoiceDocument({ snapshot }: { snapshot: InvoiceSnapshot }) {
  const { business, items, totals, payment, tax } = snapshot;

  const qrPayload = {
    invoiceType: "TAX_INVOICE",
    invoiceNo: snapshot.invoiceNo,
    invoiceDate: snapshot.invoiceDate,
    orderNo: snapshot.orderNo,
    orderDate: snapshot.orderDate,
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
    customer: snapshot.customer,
    billedTo: snapshot.billingAddress,
    shippedTo: snapshot.shippingAddress,
    placeOfSupply: snapshot.placeOfSupply,
    shipment: snapshot.shipment,
    items: items.map((item) => ({
      name: item.name,
      itemCode: item.itemCode,
      hsnCode: item.hsnCode,
      qty: item.qty,
      unit: item.unit,
      rate: item.rate,
      grossAmount: item.grossAmount,
      discount: item.discount,
      gstPercent: item.gstPercent,
      taxableValue: item.taxableValue,
      cgst: item.cgst,
      sgst: item.sgst,
      igst: item.igst,
      totalAmount: item.totalAmount,
    })),
    totals,
    tax,
    payment,
  };

  // Shipping is GST-inclusive at 18%: back out the GST already inside the charge.
  const shippingTax = lineTax(totals.shippingCharge, SHIPPING_GST_RATE);

  return (
    <article
      className="invoice-sheet"
      style={{
        background: WHITE,
        color: BLACK,
        width: "100%",
        maxWidth: "194mm",
        margin: "0 auto",
        padding: "8mm",
        fontFamily: "var(--font-body, system-ui, sans-serif)",
        fontSize: "9.5px",
        boxSizing: "border-box",
        position: "relative",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", gap: "8mm", alignItems: "flex-start" }}>
        <div style={{ width: "74mm" }}>
          <img
            src={business.logo}
            alt={`${business.name} and ${business.legalName}`}
            style={{ display: "block", width: "100%", height: "auto", filter: "grayscale(100%) contrast(160%)" }}
          />
          <p style={{ margin: "4px 0 0", fontSize: "8.5px", lineHeight: 1.45 }}>
            <b style={{ textTransform: "uppercase", letterSpacing: "0.08em" }}>{business.name}</b>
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
          <p style={{ margin: 0, fontSize: "17px", fontWeight: 800, letterSpacing: "0.2em", color: BLACK }}>TAX INVOICE</p>
          <p style={{ margin: "1px 0 5px", fontSize: "7.5px", letterSpacing: "0.14em", textTransform: "uppercase", color: BLACK }}>
            Original for recipient
          </p>
          <table style={{ borderCollapse: "collapse", marginLeft: "auto", fontSize: "8.5px" }}>
            <tbody>
              <tr>
                <td style={{ ...cell, background: WHITE, fontWeight: 700 }}>Invoice No</td>
                <td style={{ ...cell, fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>{snapshot.invoiceNo}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: WHITE, fontWeight: 700 }}>Invoice Date</td>
                <td style={cell}>{dateTime(snapshot.invoiceDate)}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: WHITE, fontWeight: 700 }}>Order No</td>
                <td style={cell}>{snapshot.orderNo}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: WHITE, fontWeight: 700 }}>Order Date</td>
                <td style={cell}>{dateOnly(snapshot.orderDate)}</td>
              </tr>
              <tr>
                <td style={{ ...cell, background: WHITE, fontWeight: 700 }}>Payment</td>
                <td style={cell}>
                  {payment.status} · {payment.kind}
                </td>
              </tr>
              <tr>
                <td style={{ ...cell, background: WHITE, fontWeight: 700 }}>
                  {snapshot.shipment?.shipmentNo ? "Shipment No" : "Courier"}
                </td>
                <td style={cell}>
                  {snapshot.shipment?.shipmentNo
                    ? snapshot.shipment.shipmentNo
                    : dash(snapshot.shipment?.courierName || "India Post")}
                </td>
              </tr>
              <tr>
                <td style={{ ...cell, background: WHITE, fontWeight: 700 }}>
                  {snapshot.shipment?.shipmentNo ? "AWB No" : "Tracking No"}
                </td>
                <td style={{ ...cell, fontFamily: "ui-monospace, monospace" }}>{dash(snapshot.shipment?.awbNo)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ borderTop: `2px solid ${BLACK}`, margin: "6px 0 7px" }} />

      {/* Receiver blocks */}
      <div style={{ display: "flex", gap: "8px" }}>
        <PartyBlock
          heading="Details of receiver (billed to)"
          address={snapshot.billingAddress}
        />
        <PartyBlock
          heading="Details of receiver (ship to)"
          address={snapshot.shippingAddress}
          extra={<p style={{ margin: 0 }}>Place of supply: {dash(snapshot.placeOfSupply)}</p>}
        />
      </div>

      {/* Items */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "7px", fontSize: "8px", tableLayout: "fixed" }}>
        <thead>
          <tr>
            <th style={{ ...th, width: "3%" }}>Sl</th>
            <th style={{ ...th, width: "10%" }}>Item Code</th>
            <th style={{ ...th, width: "11%" }}>Barcode</th>
            <th style={{ ...th, width: "22%" }}>Description</th>
            <th style={{ ...th, width: "6%" }}>HSN</th>
            <th style={{ ...th, width: "6%" }}>MRP</th>
            <th style={{ ...th, width: "5%" }}>Qty</th>
            <th style={{ ...th, width: "4%" }}>Unit</th>
            <th style={{ ...th, width: "7%" }}>Rate</th>
            <th style={{ ...th, width: "7%" }}>Amount</th>
            <th style={{ ...th, width: "5%" }}>Disc.</th>
            <th style={{ ...th, width: "7%" }}>Taxable</th>
            <th style={{ ...th, width: "7%" }}>Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item.itemCode ?? item.name}-${index}`} style={{ breakInside: "avoid", pageBreakInside: "avoid" }}>
              <td style={{ ...cell, textAlign: "center" }}>{index + 1}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace", overflowWrap: "anywhere" }}>{dash(item.itemCode)}</td>
              <td style={{ ...cell, fontFamily: "ui-monospace, monospace", fontSize: "7.5px", overflowWrap: "anywhere" }}>
                {item.barcodes.length ? item.barcodes.map((b) => b.barcode).join(", ") : <span>missing</span>}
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

      {/* Shipping charges — separate table on the same column grid */}
      <ShippingChargesTable amount={totals.shippingCharge} cell={cell} variant="tax" />

      {/* Tax table */}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "8px", fontSize: "8px" }}>
        <thead>
          <tr>
            <th style={{ ...th, width: "6%" }}>Sl</th>
            <th style={{ ...th }}>Taxable Value</th>
            <th style={{ ...th }}>CGST %</th>
            <th style={{ ...th }}>CGST Amt</th>
            <th style={{ ...th }}>SGST %</th>
            <th style={{ ...th }}>SGST Amt</th>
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
          <tr style={{ fontWeight: 700, background: WHITE }}>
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
      <div style={{ display: "flex", gap: "8px", marginTop: "7px", breakInside: "avoid", pageBreakInside: "avoid" }}>
        <div style={{ ...cell, flex: 1 }}>
          <p style={label}>Payment</p>
          <p style={{ margin: "2px 0 0", lineHeight: 1.55 }}>
            Mode: <b>{payment.mode}</b> · Status: <b>{payment.status}</b>
            {payment.amountReceived > 0 ? <> – Amount Received: <b>{money2(payment.amountReceived)}</b></> : null}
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
          <p style={{ margin: "5px 0 0", fontSize: "7.5px", color: BLACK, lineHeight: 1.45 }}>
            Prices include GST. The tax table shows the GST already contained in these amounts; it is not added again.
          </p>
        </div>
        <table style={{ borderCollapse: "collapse", minWidth: "74mm", fontSize: "8.5px" }}>
          <tbody>
            {([
              ["Total product amount", money2(totals.subTotal)],
              ["Product discount", totals.lineDiscount ? `− ${money2(totals.lineDiscount)}` : money2(0)],
              ["Bill discount", totals.billDiscount ? `− ${money2(totals.billDiscount)}` : money2(0)],
              [
                "Shipping charges",
                <>
                  {money2(totals.shippingCharge)}
                  {totals.shippingCharge > 0 && (
                    <span style={{ display: "block", fontSize: "7px", fontWeight: 400, color: BLACK, marginTop: "1px" }}>
                      (Includes GST {money2(shippingTax.gst)} · Taxable {money2(shippingTax.taxable)})
                    </span>
                  )}
                </>,
              ],
              ["Taxable value", money2(totals.taxableValue)],
              ["CGST", money2(totals.cgst)],
              ["SGST", money2(totals.sgst)],
              ["IGST", money2(totals.igst)],
              ["Round off", money2(totals.roundOff)],
            ] as [string, React.ReactNode][]).map(([name, value]) => (
              <tr key={name}>
                <td style={{ ...cell, color: BLACK }}>{name}</td>
                <td style={{ ...cell, textAlign: "right" }}>{value}</td>
              </tr>
            ))}
            <tr style={{ background: WHITE, fontWeight: 800 }}>
              <td style={cell}>Amount payable</td>
              <td style={{ ...cell, textAlign: "right" }}>{money(totals.netAmount)}</td>
            </tr>
            <tr>
              <td style={{ ...cell, color: BLACK }}>Advance received</td>
              <td style={{ ...cell, textAlign: "right" }}>{money2(totals.amountPaid)}</td>
            </tr>
            <tr style={{ fontWeight: 700 }}>
              <td style={cell}>{payment.kind === "COD" ? "To be collected (COD)" : "Balance due"}</td>
              <td style={{ ...cell, textAlign: "right" }}>{money2(payment.kind === "COD" ? totals.codCollect : totals.balanceDue)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Invoice barcode — full invoice payload, centred at the bottom */}
      <InvoiceBarcodeBlock payload={qrPayload} reference={snapshot.invoiceNo} />

      {/* Footer */}
      <div
        style={{
          marginTop: "8px",
          borderTop: `1px solid ${BLACK}`,
          paddingTop: "5px",
          display: "flex",
          justifyContent: "space-between",
          gap: "10mm",
          fontSize: "7.5px",
          color: BLACK,
          breakInside: "avoid",
          pageBreakInside: "avoid",
        }}
      >
        <p style={{ margin: 0, lineHeight: 1.5 }}>
          <b>{business.name}</b> by {business.legalName}
          <br />
          {business.address}
          <br />
          Phone: {dash(business.phone)} · Email: {business.email} · {business.website}
        </p>
        <div style={{ textAlign: "right" }}>
          <p style={{ margin: 0, fontWeight: 700 }}>For {business.legalName}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/signature.png"
            alt="Authorised signature"
            style={{ display: "block", height: "13mm", width: "auto", margin: "0 0 0 auto", filter: "grayscale(100%) contrast(160%)" }}
          />
          <p style={{ margin: 0, borderTop: `1px solid ${BLACK}`, paddingTop: "2px" }}>Authorised signatory</p>
        </div>
      </div>

      {/* E.&O.E. — extreme bottom-left */}
      <p style={{ margin: "6px 0 0", fontSize: "7.5px", color: BLACK, textAlign: "left" }}>E.&O.E.</p>
    </article>
  );
}
