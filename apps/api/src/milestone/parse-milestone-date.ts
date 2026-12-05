import { validateAndParseDate } from "../utils/validate-dates";

export function parseMilestoneDate(value: string | null | undefined) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return validateAndParseDate(value, "dueDate");
}
