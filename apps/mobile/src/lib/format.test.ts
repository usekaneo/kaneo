import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  addDays,
  formatClock,
  formatDay,
  formatDueShort,
  formatLongDate,
  normalizeProjectKey,
  relativeShort,
  relativeLong,
  formatDuration,
  parseDay,
  suggestProjectKey,
  ticketId,
  toIsoDay,
} from "./format";
import { i18n } from "./i18n";

describe("parseDay", () => {
  it("returns null for empty values", () => {
    expect(parseDay(null)).toBeNull();
  });

  it("does not roll an impossible date into the next month", () => {
    expect(parseDay("2026-02-29")).toBeNull();
    expect(parseDay("2026-13-01")).toBeNull();
    expect(parseDay("2024-02-29")).toEqual({ y: 2024, m: 1, d: 29 });
    expect(parseDay("0099-12-31")).toEqual({ y: 99, m: 11, d: 31 });
    expect(toIsoDay({ y: 99, m: 0, d: 5 })).toBe("0099-01-05");
  });
});

describe("addDays", () => {
  it("rolls over month and year boundaries", () => {
    expect(addDays({ y: 2026, m: 11, d: 31 }, 1)).toEqual({
      y: 2027,
      m: 0,
      d: 1,
    });
  });
});

describe("durations", () => {
  it("formats the largest useful units", () => {
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(5 * 60)).toBe("5m");
    expect(formatDuration(2 * 3600 + 15 * 60)).toBe("2h 15m");
  });

  it("formats a running timer as a clock", () => {
    expect(formatClock(3661)).toBe("01:01:01");
    expect(formatClock(-5)).toBe("00:00:00");
  });
});

describe("ticketId", () => {
  it("handles an absent project key or task number", () => {
    expect(ticketId(null, 12)).toBe("#12");
    expect(ticketId("kan", null)).toBe("");
  });
});

describe("normalizeProjectKey", () => {
  it("keeps up to five uppercase letters and digits", () => {
    expect(normalizeProjectKey("pr-2.j_Ex")).toBe("PR2JE");
  });
});

describe("suggestProjectKey", () => {
  it("uses initials for multiple words or a trimmed prefix", () => {
    expect(suggestProjectKey("Mobile App Launch")).toBe("MAL");
    expect(suggestProjectKey("   kaneo ")).toBe("KAN");
    expect(suggestProjectKey("  ")).toBe("PRJ");
  });
});

describe("localized dates and relative times", () => {
  afterEach(async () => {
    vi.useRealTimers();
    await i18n.changeLanguage("en-US");
  });

  it("keeps English calendar and relative labels across local day boundaries", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 9, 12));
    expect(formatDay({ y: 2026, m: 2, d: 9 })).toBe("Mar 9");
    expect(formatDay({ y: 2025, m: 2, d: 9 })).toBe("Mar 9, 2025");
    expect(formatDueShort("2026-03-09")).toBe("Today");
    expect(formatDueShort("2026-03-10")).toBe("Tomorrow");
    expect(formatDueShort("2026-03-11")).toBe("Wed, Mar 11");
    expect(relativeShort(new Date(2026, 2, 8, 23).toISOString())).toBe(
      "Yesterday",
    );
    expect(relativeLong(new Date(2026, 2, 8, 23).toISOString())).toBe(
      "Yesterday",
    );
  });

  it("reads the active locale and translations on each call", async () => {
    const date = new Date(2026, 2, 9);
    i18n.addResourceBundle(
      "de-DE",
      "mobile",
      {
        time: { today: "Heute" },
      },
      true,
      true,
    );
    await i18n.changeLanguage("de-DE");
    vi.useFakeTimers();
    vi.setSystemTime(date);
    expect(formatLongDate(date)).toContain("März");
    expect(formatDueShort("2026-03-09")).toBe("Heute");
    i18n.removeResourceBundle("de-DE", "mobile");
  });
});
