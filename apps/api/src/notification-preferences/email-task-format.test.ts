import { describe, expect, it } from "vite-plus/test";
import {
  emailDueDate,
  resolveDueStatus,
  resolveLabelColor,
} from "./email-task-format";

describe("email task format", () => {
  it("accepts hex colors and rejects CSS expressions", () => {
    expect(resolveLabelColor("#123abc")).toBe("#123abc");
    expect(resolveLabelColor("var(--x)")).toBe("#A1A1A1");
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
});
