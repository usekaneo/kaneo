const rateLimitHeaders = [
  "retry-after",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
];

export function providerRateLimitHeaders(
  headers: Headers,
): Record<string, string> {
  return Object.fromEntries(
    rateLimitHeaders.flatMap((name) => {
      const value = headers.get(name);
      return value === null ? [] : [[name, value]];
    }),
  );
}
