import { describe, expect, it } from "vitest";
import {
  buildCounterScopeAndKey,
  buildPosInvoicePayload,
  erpFinancialYear,
  expandDocTokens,
  isErpPosSyncEnabled,
  istBusinessDateMidnight,
  nextPosInvoiceNumber,
  normalizeMobile10,
} from "@/lib/erp/pos-invoice";

describe("ERP POS invoice & E-COM customer sync helpers", () => {
  it("computes Indian financial year and midnight UTC business date in IST", () => {
    // 2026-04-01 00:30 IST -> 2026-03-31 19:00 UTC -> FY 2026-2027, date 2026-04-01T00:00:00.000Z
    const aprilStartIst = new Date("2026-03-31T19:00:00.000Z");
    expect(erpFinancialYear(aprilStartIst)).toBe("2026-2027");
    expect(istBusinessDateMidnight(aprilStartIst).toISOString()).toBe("2026-04-01T00:00:00.000Z");

    // 2026-03-31 23:30 IST -> 2026-03-31 18:00 UTC -> FY 2025-2026
    const marchEndIst = new Date("2026-03-31T18:00:00.000Z");
    expect(erpFinancialYear(marchEndIst)).toBe("2025-2026");
    expect(istBusinessDateMidnight(marchEndIst).toISOString()).toBe("2026-03-31T00:00:00.000Z");
  });

  it("expands ERP docsetup prefix tokens identically to docnumber.js", () => {
    const dt = new Date("2026-12-16T06:00:00.000Z");
    expect(expandDocTokens("TFJ/[YY]/", "2026-2027", dt)).toBe("TFJ/26/");
    expect(expandDocTokens("TFJ/[YYYY]/[FYY]/", "2026-2027", dt)).toBe("TFJ/2026/26-27/");
    expect(expandDocTokens("POS-[MMM]-", "2026-2027", dt)).toBe("POS-Dec-");
  });

  it("builds exact ERP counter key for Yearly vs Never validity", () => {
    const yearly = buildCounterScopeAndKey({
      validity: "Yearly",
      prefix: "TFJ/26/",
      docType: "POS",
      businessId: "6a853cdefb266c4358beb548",
      locationId: "6a858d389d37d436b1fc02b0",
      finYear: "2026-2027",
    });
    expect(yearly.key).toBe("doc:POS:TFJ/26/|6a853cdefb266c4358beb548|6a858d389d37d436b1fc02b0|2026-2027");

    const never = buildCounterScopeAndKey({
      validity: "Never",
      prefix: "TFJ/26/",
      docType: "POS",
      businessId: "6a853cdefb266c4358beb548",
      locationId: "6a858d389d37d436b1fc02b0",
      finYear: "2026-2027",
    });
    expect(never.key).toBe("doc:POS:TFJ/26/|6a853cdefb266c4358beb548|6a858d389d37d436b1fc02b0|-");
  });

  it("normalizes Indian mobile numbers to last 10 digits", () => {
    expect(normalizeMobile10("+91 98402 74020")).toBe("9840274020");
    expect(normalizeMobile10("919840274020")).toBe("9840274020");
    expect(normalizeMobile10("9840274020")).toBe("9840274020");
    expect(normalizeMobile10("")).toBe("");
  });

  it("honours ERP_POS_SYNC_ENABLED kill switch", () => {
    const prevFlag = process.env.ERP_POS_SYNC_ENABLED;
    const prevUri = process.env.ERP_MONGODB_URI;
    try {
      process.env.ERP_MONGODB_URI = "mongodb://example.invalid/grooretailerp1";
      delete process.env.ERP_POS_SYNC_ENABLED;
      expect(isErpPosSyncEnabled()).toBe(true);

      process.env.ERP_POS_SYNC_ENABLED = "false";
      expect(isErpPosSyncEnabled()).toBe(false);
    } finally {
      if (prevFlag === undefined) delete process.env.ERP_POS_SYNC_ENABLED;
      else process.env.ERP_POS_SYNC_ENABLED = prevFlag;
      if (prevUri === undefined) delete process.env.ERP_MONGODB_URI;
      else process.env.ERP_MONGODB_URI = prevUri;
    }
  });

  it("builds ERP-compliant PosInvoice payload with E-COM customer, UPI/Card payment, discount & shipping", () => {
    const payload = buildPosInvoicePayload({
      order: {
        orderNo: "WE-20261216-0005",
        subTotal: 1000,
        discountTotal: 100,
        gstTotal: 42.86,
        shippingCharge: 80,
        netAmount: 980,
        couponCode: "SAVE100",
        paymentTransactionId: "pay_Test123",
        paidAt: new Date("2026-12-16T05:15:00.000Z"),
      },
      invoiceNo: "TFJ/26/04898",
      businessId: "6a853cdefb266c4358beb548",
      locationId: "6a858d389d37d436b1fc02b0",
      counterId: "6ae9a4c39c14dc0a699785da",
      finYear: "2026-2027",
      customerDoc: {
        _id: "cust_1",
        typeId: "6b08300a00dc7189ef3e25c8",
        firstName: "Indu",
        billingMobile: "9481170848",
        billingCity: "Bangalore",
        billingState: "Karnataka",
        contactId: "e-com1",
      },
      resolvedItems: [
        {
          itemId: "item_1",
          barcodeNo: "8A3896",
          itemCode: "10-CTNSLK",
          name: "10-CTNSLK",
          description: "SOFT SPUN SILK",
          hsn: "500790",
          gst: 5,
          uom: "Mtr",
          uomType: "MTR",
          groupName: "FABRICS",
          batchType: "batch",
          qty: 2,
          closing: 9,
          rsp: 500,
          rate: 500,
          image: "",
          grcNo: "05394",
          netAmount: 1000,
        },
      ],
      at: new Date("2026-12-16T05:15:00.000Z"),
    });

    expect(payload.invoiceNo).toBe("TFJ/26/04898");
    expect(payload.salesChannel).toBe("");
    expect(payload.billingType).toBe("UPI/Card");
    expect(payload.paymentStatus).toBe("Paid");
    expect(payload.shipping).toBe(80);
    expect(payload.totalAmount).toBe(980);
    expect(payload.paid).toBe(980);
    expect(payload.sellDue).toBe(0);
    expect(payload.payments.find((p) => p.method === "Cash")?.amount).toBe("");
    expect(payload.payments.find((p) => p.method === "UPI/Card")?.amount).toBe("980");
    expect(payload.customerSnapshot.typeId).toBe("6b08300a00dc7189ef3e25c8");
    expect(payload.customerSnapshot.contactId).toBe("e-com1");
    expect(payload.items[0].discountAmt).toBe("100");
    expect(payload.items[0].netAmount).toBe(900);
    expect(payload.roundOff).toBe(0);
    expect(payload.sellNote).toContain("Website Order: WE-20261216-0005");
    expect(payload.sellNote).toContain("Razorpay: pay_Test123");
  });

  it("allocates WE/26/01000 from Ecomm Invoice Doc Setup even when configured on Warehouse location", async () => {
    const docSetupDocs = [
      {
        _id: "pos_jnr",
        documentType: "POS",
        prefix: "TFJ/[YY]/",
        suffix: "",
        autoNumberLength: 5,
        startFrom: 4626,
        validity: "Never",
        finYear: "2026-2027",
        businessId: "6a853cdefb266c4358beb548",
        locationId: "6a858d389d37d436b1fc02b0",
        status: true,
      },
      {
        _id: "ecomm_wh",
        documentType: "Ecomm Invoice",
        prefix: "WE/[YY]/",
        suffix: "",
        autoNumberLength: 5,
        startFrom: 1000,
        validity: "Never",
        finYear: "2026-2027",
        businessId: "6a853cdefb266c4358beb548",
        locationId: "6a858ded9d37d436b1fc02dc",
        status: true,
      },
    ];
    const counters = new Map<string, { key: string; seq: number }>();

    const matches = (doc: Record<string, unknown>, filter: Record<string, unknown>): boolean =>
      Object.entries(filter).every(([k, v]) => {
        if (k === "$or") return (v as Record<string, unknown>[]).some((clause) => matches(doc, clause));
        if (k === "$and") return (v as Record<string, unknown>[]).every((clause) => matches(doc, clause));
        if (v && typeof v === "object" && "$ne" in v) return doc[k] !== (v as { $ne: unknown }).$ne;
        return String(doc[k] ?? "") === String(v ?? "");
      });

    const fakeDb = {
      collection(name: string) {
        if (name === "docsetup") {
          return {
            async findOne(filter: Record<string, unknown>) {
              return docSetupDocs.find((d) => matches(d, filter)) ?? null;
            },
          };
        }
        if (name === "posinvoice") {
          return {
            find() {
              return { async toArray() { return []; } };
            },
          };
        }
        if (name === "counter") {
          return {
            async findOne(filter: { key: string }) {
              return counters.get(filter.key) ?? null;
            },
            async updateOne(filter: { key: string }, update: { $max?: { seq: number }; $setOnInsert?: Record<string, unknown> }) {
              const cur = counters.get(filter.key) ?? { key: filter.key, seq: 0 };
              if (update.$max && cur.seq < update.$max.seq) cur.seq = update.$max.seq;
              counters.set(filter.key, cur);
            },
            async findOneAndUpdate(filter: { key: string }, update: { $inc?: { seq: number } }) {
              const cur = counters.get(filter.key) ?? { key: filter.key, seq: 0 };
              if (update.$inc) cur.seq += update.$inc.seq;
              counters.set(filter.key, cur);
              return cur;
            },
          };
        }
        throw new Error(`Unexpected collection: ${name}`);
      },
    };

    const at = new Date("2026-12-17T14:00:00.000Z");
    const first = await nextPosInvoiceNumber(fakeDb as never, {
      businessId: "6a853cdefb266c4358beb548",
      locationId: "6a8548c740f8ec449f69ce63",
      finYear: "2026-2027",
      at,
    });
    const second = await nextPosInvoiceNumber(fakeDb as never, {
      businessId: "6a853cdefb266c4358beb548",
      locationId: "6a8548c740f8ec449f69ce63",
      finYear: "2026-2027",
      at,
    });

    expect(first).toBe("WE/26/01000");
    expect(second).toBe("WE/26/01001");
    expect([...counters.keys()][0]).toBe(
      "doc:Ecomm Invoice:WE/26/|6a853cdefb266c4358beb548|6a858ded9d37d436b1fc02dc|-",
    );
  });

  it("supports TEMPLE FABRICS C2 POS invoices with null counterId", () => {
    const payload = buildPosInvoicePayload({
      order: {
        orderNo: "WE-20261221-0001",
        shippingCharge: 150,
        discountTotal: 0,
        netAmount: 640,
        paymentTransactionId: "pay_C2Test",
        paidAt: new Date("2026-12-21T06:00:00.000Z"),
      },
      invoiceNo: "WE/26/01022",
      businessId: "6a853cdefb266c4358beb548",
      locationId: "6a8548c740f8ec449f69ce63",
      counterId: null,
      finYear: "2026-2027",
      customerDoc: {
        _id: "cust_c2",
        typeId: "6b08300a00dc7189ef3e25c8",
        firstName: "Sanju",
        billingMobile: "9384501811",
        contactId: "e-com22",
      },
      resolvedItems: [
        {
          itemId: "item_c2",
          barcodeNo: "12A1652",
          itemCode: "12A1652",
          name: "12A1652",
          description: "FAUX, BLENDS OF MADRAS CHECKS!! FABRIC",
          hsn: "5407",
          gst: 5,
          uom: "Mtr",
          uomType: "MTR",
          groupName: "FABRICS",
          batchType: "batch",
          qty: 1,
          closing: 5,
          rsp: 490,
          rate: 490,
          image: "",
          grcNo: "01234",
          netAmount: 490,
        },
      ],
      at: new Date("2026-12-21T06:00:00.000Z"),
    });

    expect(String(payload.locationId)).toBe("6a8548c740f8ec449f69ce63");
    expect(payload.counterId).toBeNull();
    expect(payload.staffNote).toBe("ONLINE_E_COM");
    expect(payload.invoiceNo).toBe("WE/26/01022");
  });
});
