import { expect, it } from "vite-plus/test";
import { createAttemptLimiter } from "./attempt-limiter";

it("limits each key until its oldest attempt expires", () => {
  let now = 0;
  const limiter = createAttemptLimiter({
    max: 2,
    windowMs: 60_000,
    now: () => now,
  });

  expect(limiter.take("a")).toEqual({ allowed: true });
  now = 10_000;
  expect(limiter.take("a")).toEqual({ allowed: true });
  now = 15_000;
  expect(limiter.take("a")).toEqual({
    allowed: false,
    retryAfterSeconds: 45,
  });
  expect(limiter.take("b").allowed).toBe(true);
  now = 59_999;
  expect(limiter.take("a").allowed).toBe(false);
  now = 60_000;
  expect(limiter.take("a").allowed).toBe(true);
});
