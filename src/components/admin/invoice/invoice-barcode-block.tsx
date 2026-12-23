import { pdf417Barcode } from "@/lib/barcode/pdf417";
import { Barcode } from "@/components/ui/barcode";

const BLACK = "#000000";

const compact = (payload: Record<string, unknown>) =>
  JSON.stringify(payload, (_key, value) => (value === null || value === "" ? undefined : value));

/**
 * Bottom-centre block printed on every invoice: a thank-you line, a horizontal
 * PDF417 barcode carrying the complete invoice payload (invoice-level data, never
 * product barcodes), and the invoice reference printed directly below it. If a
 * payload ever exceeds PDF417 capacity, the reference itself is printed as a
 * Code 128 barcode so the page still produces a scannable, invoice-level symbol.
 */
export function InvoiceBarcodeBlock({ payload, reference }: { payload: Record<string, unknown>; reference: string }) {
  const barcode = pdf417Barcode(compact(payload));

  return (
    <div style={{ marginTop: "8px", textAlign: "center", breakInside: "avoid", pageBreakInside: "avoid" }}>
      <p style={{ margin: 0, fontSize: "9px", letterSpacing: "0.12em", textTransform: "uppercase", color: BLACK, fontWeight: 700 }}>
        Thank you for shopping with us
      </p>
      <div style={{ marginTop: "5px", display: "flex", justifyContent: "center" }}>
        {barcode ? (
          <svg
            viewBox={`0 0 ${barcode.width} ${barcode.height}`}
            style={{ width: "140mm", height: "auto", display: "block" }}
            shapeRendering="crispEdges"
            role="img"
            aria-label={`Invoice barcode ${reference}`}
          >
            <rect width="100%" height="100%" fill="#ffffff" />
            {barcode.rects.map((r, i) => (
              <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill="#000000" />
            ))}
          </svg>
        ) : (
          <Barcode value={reference} height={56} moduleWidth={1.2} showText={false} />
        )}
      </div>
      <p style={{ margin: "3px 0 0", fontSize: "8px", fontFamily: "ui-monospace, monospace", letterSpacing: "0.04em" }}>
        {reference}
      </p>
    </div>
  );
}
