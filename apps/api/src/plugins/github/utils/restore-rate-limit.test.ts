import { expect, it } from "vite-plus/test";
import { githubRestoreRateLimitDelay } from "./restore-rate-limit";

const now = 1_700_000_000_000;
const http = (
  status: number,
  message: string,
  headers: Record<string, string> = {},
) => Object.assign(new Error(message), { status, response: { headers } });

it("recognizes secondary 403 without headers and backs off exponentially", () => {
  const error = http(403, "You have exceeded a secondary rate limit");
  expect(githubRestoreRateLimitDelay(error, 0, now)).toBe(60_000);
  expect(githubRestoreRateLimitDelay(error, 1, now)).toBe(120_000);
});
it("ignores primary reset when quota remains on 429", () => {
  const error = http(429, "rate limited", {
    "x-ratelimit-remaining": "5",
    "x-ratelimit-reset": String((now + 3_600_000) / 1000),
  });
  expect(githubRestoreRateLimitDelay(error, 0, now)).toBe(60_000);
});
it("uses the primary reset only when quota is exhausted", () => {
  const error = http(403, "rate limited", {
    "x-ratelimit-remaining": "0",
    "x-ratelimit-reset": String((now + 90_000) / 1000),
  });
  expect(githubRestoreRateLimitDelay(error, 0, now)).toBe(90_000);
});
it("waits for exhausted primary quota when Retry-After is shorter", () => {
  const error = http(429, "rate limited", {
    "retry-after": "3",
    "x-ratelimit-remaining": "0",
    "x-ratelimit-reset": String((now + 90_000) / 1000),
  });
  expect(githubRestoreRateLimitDelay(error, 0, now)).toBe(90_000);
});
it("does not retry normal permission errors or ordinary server errors as rate limits", () => {
  expect(
    githubRestoreRateLimitDelay(http(403, "Resource not accessible")),
  ).toBeUndefined();
  expect(githubRestoreRateLimitDelay(http(502, "Bad gateway"))).toBeUndefined();
});
it("recognizes secondary-limit messages in the provider response body", () => {
  expect(
    githubRestoreRateLimitDelay({
      status: 403,
      response: { data: { message: "secondary rate limit" } },
    }),
  ).toBe(60_000);
});

it("honors a longer Retry-After when primary quota is exhausted", () => {
  const error = http(429, "rate limited", {
    "retry-after": "120",
    "x-ratelimit-remaining": "0",
    "x-ratelimit-reset": String((now + 90_000) / 1000),
  });
  expect(githubRestoreRateLimitDelay(error, 0, now)).toBe(120_000);
});
it("honors Retry-After but ignores reset when primary quota remains", () => {
  const error = http(429, "rate limited", {
    "retry-after": "3",
    "x-ratelimit-remaining": "5",
    "x-ratelimit-reset": String((now + 90_000) / 1000),
  });
  expect(githubRestoreRateLimitDelay(error, 0, now)).toBe(3000);
});
