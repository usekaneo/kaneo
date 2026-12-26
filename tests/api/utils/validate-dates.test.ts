import { describe, expect, it } from "vite-plus/test";
import { validateAndParseDate } from "../../../apps/api/src/utils/validate-dates";

describe("validateAndParseDate", () => {
  it.each(["2026-02-29", "2024-02-30T00:20:00-03:00", "2026-04-31T12:00:00Z"])(
    "rejects normalized calendar overflow in %s",
    (value) => {
      expect(() => validateAndParseDate(value, "dueDate")).toThrow(
        /Invalid dueDate/,
      );
    },
  );

  it("checks the date as written before applying its time zone", () => {
    expect(
      validateAndParseDate(
        "2024-02-29T00:30:00+02:00",
        "dueDate",
      ).toISOString(),
    ).toBe("2024-02-28T22:30:00.000Z");
  });

  it("should throw on an invalid date string", () => {
    expect(() => validateAndParseDate("not-a-date", "dueDate")).toThrowError(
      /Invalid dueDate/,
    );
  });

  it("should throw on a whitespace-only string", () => {
    expect(() => validateAndParseDate("   ", "dueDate")).toThrowError(
      /dueDate cannot be an empty string/,
    );
  });
});
