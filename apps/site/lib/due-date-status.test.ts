import { expect, test, vi } from "vite-plus/test";
import { getDueDateStatus } from "./due-date-status";

test("the project preview counts calendar days, including across midnight", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 0, 7, 0, 1));
    const yesterday = new Date(2026, 0, 6, 23, 59).toISOString();
    expect(getDueDateStatus(yesterday)).toBe("overdue");
    expect(getDueDateStatus(yesterday, true)).toBe("far-future");
    expect(getDueDateStatus(new Date(2026, 0, 10, 23).toISOString())).toBe(
      "due-soon",
    );
    expect(getDueDateStatus(null)).toBe("no-due-date");
  } finally {
    vi.useRealTimers();
  }
});
