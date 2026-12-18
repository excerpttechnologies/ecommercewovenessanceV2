import { describe, expect, it } from "vitest";
import { orderLookupFilter, orderUrlSlug } from "@/lib/order-ref";

describe("orderUrlSlug", () => {
  it("converts synced ERP bill numbers to URL-safe dash slugs and falls back to orderNo", () => {
    expect(orderUrlSlug({ orderNo: "WE-20261218-0001", erpInvoiceNo: "WE/26/01019" })).toBe("WE-26-01019");
    expect(orderUrlSlug({ orderNo: "WE-20261215-0001", erpInvoiceNo: null })).toBe("WE-20261215-0001");
    expect(orderUrlSlug({ orderNo: "WE-20261215-0001", erpInvoiceNo: "" })).toBe("WE-20261215-0001");
  });
});

describe("orderLookupFilter", () => {
  it("resolves WE-26-01019 dash slugs to both dash and slash forms", () => {
    expect(orderLookupFilter("WE-26-01019")).toEqual({
      $or: [
        { orderNo: "WE-26-01019" },
        { erpInvoiceNo: "WE-26-01019" },
        { orderNo: "WE/26/01019" },
        { erpInvoiceNo: "WE/26/01019" },
      ],
    });
  });

  it("keeps legacy WE-YYYYMMDD-0001 lookups clean without bogus slash rewrites", () => {
    expect(orderLookupFilter("WE-20261218-0001")).toEqual({
      $or: [{ orderNo: "WE-20261218-0001" }, { erpInvoiceNo: "WE-20261218-0001" }],
    });
  });
});
