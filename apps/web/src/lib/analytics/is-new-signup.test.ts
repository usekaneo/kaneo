import { describe, expect, it } from "vite-plus/test";
import { isNewSignup } from "./is-new-signup";

const now = Date.parse("2026-10-05T09:00:00Z");

describe("isNewSignup", () => {
  it("includes the first thirty minutes after signup", () => {
    expect(isNewSignup(new Date("2026-10-05T08:30:00Z"), now)).toBe(true);
    expect(isNewSignup("2026-10-05T08:29:59Z", now)).toBe(false);
  });

  it("ignores future timestamps", () => {
    expect(isNewSignup("2026-10-05T09:05:00Z", now)).toBe(false);
  });
});
