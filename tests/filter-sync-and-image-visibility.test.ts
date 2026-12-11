import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache } from "@/lib/cache";
import { probeImage } from "@/lib/erp-images";

describe("Image validation & broken-image exclusion", () => {
  beforeEach(() => {
    clearCache();
    const state = (globalThis as typeof globalThis & {
      __erpImageProbe?: { cache: Map<string, unknown>; inflight: Map<string, unknown>; hostDownUntil: Map<string, number> };
    }).__erpImageProbe;
    state?.cache.clear();
    state?.hostDownUntil.clear();
  });

  it("does not optimistically trust 404 images on DigitalOcean Spaces or wovenessence domains", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404, headers: { "content-type": "text/html" } })));

    const result = await probeImage("https://templeimg.blr1.digitaloceanspaces.com/missing-saree.jpg");

    expect(result).toBe(false);
  });

  it("does not treat 401 /api/files responses as valid images", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401, headers: { "content-type": "application/json" } })));

    const result = await probeImage("https://erp.wovenessence.in/api/files/aa/secret.jpg");

    expect(result).toBe(false);
  });

  it("accepts reachable image/* responses from storage hosts", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([0xff, 0xd8]), { status: 206, headers: { "content-type": "image/jpeg" } })));

    const result = await probeImage("https://erp.wovenessence.in/api/files/bb/valid.jpg");

    expect(result).toBe(true);
  });

  it("does not pause an entire host after a single transient network error", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(new Response(new Uint8Array([0xff, 0xd8]), { status: 206, headers: { "content-type": "image/jpeg" } }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await probeImage("https://erp.wovenessence.in/august_8A_images/slow-1.jpg")).toBeNull();
    expect(await probeImage("https://erp.wovenessence.in/august_8A_images/fast-2.jpg")).toBe(true);
  });
});
