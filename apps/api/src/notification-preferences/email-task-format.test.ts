import { describe, expect, it } from "vite-plus/test";
import {
  emailDueDate,
  getInitials,
  resolveColumnIcon,
  resolveDueStatus,
  resolveLabelColor,
  resolvePriority,
} from "./email-task-format";

describe("email task format", () => {
  it("maps label color names and keeps hex values", () => {
    expect(resolveLabelColor("purple")).toBe("#8E51FF");
    expect(resolveLabelColor("fuchsia")).toBe("#C800DE");
    expect(resolveLabelColor("#123abc")).toBe("#123abc");
    expect(resolveLabelColor("var(--x)")).toBe("#A1A1A1");
  });

  it("uses the column icon, then the default for its slug", () => {
    expect(
      resolveColumnIcon({ slug: "x", icon: "CircleDot", isFinal: false }),
    ).toBe("circle-dot");
    expect(
      resolveColumnIcon({ slug: "in-review", icon: null, isFinal: false }),
    ).toBe("search");
    expect(
      resolveColumnIcon({ slug: "custom", icon: "Rocket", isFinal: true }),
    ).toBe("check-circle");
  });

  it("drops tasks without a priority", () => {
    expect(resolvePriority("high")).toBe("high");
    expect(resolvePriority("no-priority")).toBeUndefined();
    expect(resolvePriority(null)).toBeUndefined();
  });

  it("matches the board's due date thresholds", () => {
    const now = new Date("2026-10-11T12:00:00Z");
    expect(resolveDueStatus(new Date("2026-10-10T12:00:00Z"), false, now)).toBe(
      "overdue",
    );
    expect(resolveDueStatus(new Date("2026-10-14T12:00:00Z"), false, now)).toBe(
      "due-soon",
    );
    expect(resolveDueStatus(new Date("2026-10-20T12:00:00Z"), false, now)).toBe(
      "far-future",
    );
    expect(resolveDueStatus(new Date("2026-10-10T12:00:00Z"), true, now)).toBe(
      "far-future",
    );
  });

  it("keeps the selected calendar day in email and expires it at the next local midnight", () => {
    const instant = new Date("2026-04-05T17:00:00Z");
    expect(emailDueDate(instant, "Asia/Bangkok")).toBe("2026-04-06");
    expect(emailDueDate(instant, null)).toBe(instant);
    expect(emailDueDate(null, null)).toBeUndefined();
    const spring = new Date("2026-03-08T05:00:00Z");
    expect(
      resolveDueStatus(
        spring,
        false,
        new Date("2026-03-09T03:59:59Z"),
        "America/New_York",
      ),
    ).toBe("due-soon");
    expect(
      resolveDueStatus(
        spring,
        false,
        new Date("2026-03-09T04:00:00Z"),
        "America/New_York",
      ),
    ).toBe("overdue");
  });

  it("builds initials like the web app", () => {
    expect(getInitials("Maya Kim")).toBe("MK");
    expect(getInitials("maya")).toBe("MA");
    expect(getInitials("  ")).toBeUndefined();
  });
});
