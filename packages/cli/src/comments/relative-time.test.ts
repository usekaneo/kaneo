import { describe, expect, it } from "vite-plus/test";
import { relativeTime } from "./relative-time.js";

const now = new Date(2026, 9, 8, 15, 0, 0);

describe("relativeTime", () => {
  it("treats a small clock skew into the future as just now", () => {
    expect(relativeTime(new Date(now.getTime() + 30_000), now)).toBe(
      "just now",
    );
  });

  it("counts hours earlier the same day", () => {
    expect(relativeTime(new Date(2026, 9, 8, 0, 30), now)).toBe("14h ago");
  });

  it("counts hours across midnight when it was recent", () => {
    const early = new Date(2026, 9, 8, 1, 0);
    expect(relativeTime(new Date(2026, 9, 7, 22, 0), early)).toBe("3h ago");
  });

  it("shows the date after a week", () => {
    expect(relativeTime(new Date(2026, 9, 1, 9, 0), now)).toBe("Oct 1");
  });

  it("shows the date for times well in the future", () => {
    expect(relativeTime(new Date(2026, 9, 12, 9, 0), now)).toBe("Oct 12");
  });
});
