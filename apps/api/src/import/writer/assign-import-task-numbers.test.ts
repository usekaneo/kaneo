import { describe, expect, it } from "vite-plus/test";
import { assignImportTaskNumbers } from "./assign-import-task-numbers";

const numbered = (...numbers: (number | undefined)[]) =>
  numbers.map((number) => (number === undefined ? {} : { number }));

describe("assignImportTaskNumbers", () => {
  it("numbers tasks without a source number after the highest one", () => {
    expect(
      assignImportTaskNumbers(numbered(undefined, 3, undefined, 7)),
    ).toEqual({
      numbers: [8, 3, 9, 7],
      lastNumber: 9,
    });
  });

  it("replaces zero, negative, fractional and unsafe numbers", () => {
    expect(
      assignImportTaskNumbers(
        numbered(0, -4, 2.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1, 4),
      ),
    ).toEqual({
      numbers: [5, 6, 7, 8, 9, 4],
      lastNumber: 9,
    });
  });

  it("replaces numbers too large to store with room for the rest", () => {
    expect(assignImportTaskNumbers(numbered(2_147_483_647, 1))).toEqual({
      numbers: [2, 1],
      lastNumber: 2,
    });
  });
});
