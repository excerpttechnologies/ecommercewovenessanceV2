import { describe, expect, it } from "vitest";
import {
    financialYear,
    formatInvoiceNo,
    inclusiveGst,
    isIntraState,
    taxBreakdown,
} from "@/lib/invoice/calculate";

describe("invoice numbering", () => {
    it("uses the Indian financial year (April–March)", () => {
        expect(financialYear(new Date("2026-12-16"))).toBe("2026-27");
        expect(financialYear(new Date("2026-03-31"))).toBe("2025-26");
        expect(financialYear(new Date("2026-04-01"))).toBe("2026-27");
    });

    it("formats a sequential number that is separate from the order number", () => {
        expect(formatInvoiceNo("2026-27", 1)).toBe("WE/INV/2026-27/0001");
        expect(formatInvoiceNo("2026-27", 1234)).toBe("WE/INV/2026-27/1234");
    });
});

describe("GST inclusive maths", () => {
    it("backs GST out of the price instead of adding it", () => {
        // ₹490/m × 1.5 = ₹735, and ₹735 is already GST inclusive at 5%.
        const gross = 735;
        expect(inclusiveGst(gross, 5)).toBe(35);
        // Grand total stays 735 + 108 shipping, never plus GST again.
        expect(gross + 108).toBe(843);
    });

    it("handles a 12% rate", () => {
        expect(inclusiveGst(1120, 12)).toBe(120);
    });

    it("splits the stored GST total into rate groups and CGST/SGST", () => {
        const groups = taxBreakdown(
            [
                { amount: 735, gstPercent: 5 },
                { amount: 1120, gstPercent: 12 },
            ],
            155,
            true,
        );
        expect(groups).toHaveLength(2);
        const total = groups.reduce((s, g) => s + g.gst, 0);
        expect(total).toBeCloseTo(155, 2);
        for (const g of groups) {
            expect(g.cgst + g.sgst).toBeCloseTo(g.gst, 2);
            expect(g.igst).toBe(0);
        }
    });

    it("uses IGST for an inter-state place of supply", () => {
        const [group] = taxBreakdown([{ amount: 735, gstPercent: 5 }], 35, false);
        expect(group.igst).toBe(35);
        expect(group.cgst).toBe(0);
        expect(group.sgst).toBe(0);
    });

    it("compares the business state with the place of supply", () => {
        expect(isIntraState("Karnataka", "Karnataka")).toBe(true);
        expect(isIntraState("Karnataka", "Tamil Nadu")).toBe(false);
        expect(isIntraState("Karnataka", undefined)).toBe(true);
    });
});
