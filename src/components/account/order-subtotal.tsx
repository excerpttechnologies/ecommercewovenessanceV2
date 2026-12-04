import { formatINR } from "@/lib/utils";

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
