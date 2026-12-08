import { describe, expect, it } from "vitest";
import { visibleProductName } from "@/lib/product-display-name";

describe("visibleProductName", () => {
  it("hides only the 4-SRT item name", () => {
    expect(visibleProductName("4-SRT")).toBeUndefined();
    expect(visibleProductName(" 4-srt ")).toBeUndefined();
    expect(visibleProductName("4-SRT Silk")).toBe("4-SRT Silk");
    expect(visibleProductName("4-STR")).toBe("4-STR");
  });
});
