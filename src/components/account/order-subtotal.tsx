import { formatINR } from "@/lib/utils";
import { inclusiveGst, SHIPPING_GST_RATE } from "@/lib/invoice/calculate";

type OrderSubtotalProps = {
  subtotal: number;
  gstTotal: number;
  layout?: "definition" | "table";
  label?: string;
};

const gstNote = (gstTotal: number) => (
  <span className="block text-right text-[11px] font-normal leading-4 text-[#6b7280]">
    (Includes GST {formatINR(gstTotal, { decimals: 2 })})
  </span>
);

/** "(Includes GST ₹X)" note for a GST-inclusive amount such as the shipping charge. */
export function IncludedGstNote({ gross, rate = SHIPPING_GST_RATE }: { gross: number; rate?: number }) {
  if (!(gross > 0)) return null;
  return (
    <span className="block text-right text-[11px] font-normal leading-4 text-[#6b7280]">
      (Includes GST {formatINR(inclusiveGst(gross, rate), { decimals: 2 })})
    </span>
  );
}

export function OrderSubtotal({ subtotal, gstTotal, layout = "definition", label = "Subtotal" }: OrderSubtotalProps) {
  if (layout === "table") {
    return (
      <tr>
        <td colSpan={3} className="pt-3 text-right text-muted">{label}</td>
        <td className="pt-3 text-right">
          {formatINR(subtotal)}
          {gstNote(gstTotal)}
        </td>
      </tr>
    );
  }

  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">
        {formatINR(subtotal)}
        {gstNote(gstTotal)}
      </dd>
    </div>
  );
}
