import { describe, expect, it } from "vite-plus/test";
import { upcomingOccurrences } from "./next-occurrence-date";

const iso = (dates: Date[]) => dates.map((date) => date.toISOString());

describe("upcomingOccurrences", () => {
  it("omits a preview when the browser doesn't recognize the zone", () => {
    expect(
      upcomingOccurrences(
        new Date("2026-02-01T10:00:00Z"),
        { frequency: "daily", interval: 1, timeZone: "Unknown/Zone" },
        2,
      ),
    ).toEqual([]);
  });

  it("highlights the day with a skipped final hour", () => {
    const dates = upcomingOccurrences(
      new Date("2026-03-28T01:30:00Z"),
      { frequency: "daily", interval: 1, timeZone: "America/Nuuk" },
      2,
    );
    expect(iso(dates)).toEqual([
      "2026-03-29T00:59:59.999Z",
      "2026-03-29T23:59:59.999Z",
    ]);
  });

  it("lists the next dates of a rule", () => {
    expect(
      iso(
        upcomingOccurrences(
          new Date("2026-01-31T00:00:00.000Z"),
          { frequency: "monthly", interval: 1, timeZone: "UTC" },
          2,
        ),
      ),
    ).toEqual(["2026-02-28T00:00:00.000Z", "2026-03-28T00:00:00.000Z"]);
  });

  it("follows the selected weekdays and skips weeks by the interval", () => {
    // 2026-10-05 is a Monday.
    expect(
      iso(
        upcomingOccurrences(
          new Date("2026-10-05T00:00:00.000Z"),
          {
            frequency: "weekly",
            interval: 2,
            timeZone: "UTC",
            weekdays: [1, 5],
          },
          3,
        ),
      ),
    ).toEqual([
      "2026-10-09T00:00:00.000Z",
      "2026-10-19T00:00:00.000Z",
      "2026-10-23T00:00:00.000Z",
    ]);
  });
});
