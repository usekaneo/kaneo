import { describe, expect, it } from "vite-plus/test";
import { entrySeconds } from "./entry-seconds.js";

const now = new Date("2026-10-08T12:00:00.000Z");

describe("entrySeconds", () => {
  it("falls back to the time range and never goes negative", () => {
    expect(
      entrySeconds(
        {
          startTime: "2026-10-08T09:00:00.000Z",
          endTime: "2026-10-08T09:30:00.000Z",
          duration: null,
        },
        now,
      ),
    ).toBe(1800);
    expect(
      entrySeconds(
        {
          startTime: "2026-10-08T13:00:00.000Z",
          endTime: null,
          duration: null,
        },
        now,
      ),
    ).toBe(0);
  });
});
