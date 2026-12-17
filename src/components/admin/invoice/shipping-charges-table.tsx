import { formatINR } from "@/lib/utils";
import { calcShipping, SHIPPING_SAC } from "@/lib/invoice/calculate";

const money2 = (n: number) => formatINR(Number.isFinite(n) ? n : 0, { decimals: 2 });

interface Layout {
  /** Matches the parent items table font size. */
  fontSize: string;
  /** Width of the SAC cell ≈ the Item Code column of the items table. */
  sacWidth: string;
  /** Width of the amount cell ≈ the AMOUNT column of the items table. */
  amountWidth: string;
}

const LAYOUTS: Record<"tax" | "shipping", Layout> = {
  // Items grid is 13 columns; Item Code ≈ 13/117 and Amount ≈ 8/117 of the row.
  tax: { fontSize: "8px", sacWidth: "11.1%", amountWidth: "6.8%" },
  // Shipping invoice grid: Item code column and Declared value column.
  shipping: { fontSize: "9px", sacWidth: "15%", amountWidth: "12%" },
};

/**
 * The shipping charges row as its own headerless table directly below the items
 * table: SAC 996812 | Shipping Charges | amount + included-GST note. Only three
 * cells — no empty boxes. Renders nothing when shipping is zero.
 */
export function ShippingChargesTable({
  amount,
  cell,
  variant,
}: {
  amount: number;
  /** The parent table's cell style so borders/padding match exactly. */
  cell: React.CSSProperties;
  variant: "tax" | "shipping";
}) {
  if (!(amount > 0)) return null;
  const tax = calcShipping(amount);
  const layout = LAYOUTS[variant];

  return (
    <table
      style={{
        width: "100%",
        borderCollapse: "collapse",
        marginTop: "12px",
        fontSize: layout.fontSize,
        tableLayout: "fixed",
        breakInside: "avoid",
        pageBreakInside: "avoid",
      }}
    >
      <tbody>
        <tr style={{ fontWeight: 700, background: "#fbf9fa" }}>
          <td style={{ ...cell, width: layout.sacWidth, fontFamily: "ui-monospace, monospace" }}>
            SAC {SHIPPING_SAC}
          </td>
          <td style={cell}>Shipping Charges</td>
          <td style={{ ...cell, width: layout.amountWidth, textAlign: "right" }}>
            {money2(amount)}
            <span style={{ display: "block", fontSize: "7px", fontWeight: 400, color: "#6b6672" }}>
              (Includes GST {money2(tax.gst)})
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
