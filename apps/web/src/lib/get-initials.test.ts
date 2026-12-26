import { describe, expect, it } from "vite-plus/test";
import { getInitials } from "./get-initials";

describe("getInitials", () => {
  it("returns the first two characters for a single-word name", () => {
    expect(getInitials("Çağrı")).toBe("ÇA");
  });

  it("uses the first two words despite surrounding and repeated whitespace", () => {
    expect(getInitials("  Yiğit   Ali Serin  ")).toBe("YA");
  });

  it("uses the default or normalized fallback when the name is missing", () => {
    expect(getInitials(undefined)).toBe("??");
    expect(getInitials("", "long")).toBe("LO");
  });

  it("keeps initials to two characters when uppercasing expands them", () => {
    expect(getInitials("ßeta")).toBe("SS");
    expect(getInitials("ßeta test")).toBe("ST");
  });
});
