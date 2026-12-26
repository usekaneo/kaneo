import { describe, expect, it } from "vite-plus/test";
import { validateAndParseDate } from "../../../apps/api/src/utils/validate-dates";

describe("validateAndParseDate", () => {
  it("rejects normalized calendar overflow before applying offsets", () => {
    expect(() =>
      validateAndParseDate("2024-02-30T00:20:00-03:00", "dueDate"),
    ).toThrow(/Invalid dueDate/);
  });

  it("checks the date as written before applying its time zone", () => {
    expect(
      validateAndParseDate(
        "2024-02-29T00:30:00+02:00",
        "dueDate",
      ).toISOString(),
    ).toBe("2024-02-28T22:30:00.000Z");
  });

  it("rejects whitespace-only dates", () => {
    expect(() => validateAndParseDate("   ", "dueDate")).toThrowError(
      /dueDate cannot be an empty string/,
    );
  });
});
