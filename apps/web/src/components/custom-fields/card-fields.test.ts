import { describe, expect, it } from "vite-plus/test";
import type { CustomFieldValue } from "@/hooks/queries/custom-field/use-get-custom-field-values-by-project";
import { cardFieldsForTask } from "./card-fields";

const value = (
  taskId: string,
  fieldId: string,
  fieldType: string,
  raw: string | null,
  fieldPosition: number,
): CustomFieldValue => ({
  id: `${taskId}-${fieldId}`,
  taskId,
  fieldId,
  value: raw,
  fieldName: fieldId,
  fieldPosition,
  fieldType,
  fieldOptions: null,
});

const values = [
  value("t1", "release", "date", "2026-10-22", 2),
  value("t1", "points", "number", "5", 0),
  value("t1", "billable", "boolean", "false", 1),
  value("t1", "platforms", "multiselect", "[]", 3),
  value("t1", "customer", "text", "", 4),
  value("t1", "urgent", "boolean", "true", 5),
  value("t1", "private", "text", "hidden", 6),
  value("t2", "points", "number", "3", 0),
];

describe("cardFieldsForTask", () => {
  it("keeps only visible filled fields for this task in field order", () => {
    const fields = cardFieldsForTask(values, "t1", ["private"]);
    expect(fields.map((f) => f.fieldId)).toEqual([
      "points",
      "release",
      "urgent",
    ]);
  });

  it("returns nothing without data or values for the task", () => {
    expect(cardFieldsForTask(undefined, "t1", [])).toEqual([]);
    expect(cardFieldsForTask(values, "t3", [])).toEqual([]);
  });
});
