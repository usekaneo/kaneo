import { HTTPException } from "hono/http-exception";
import type { customFieldDefinitionTable } from "../database/schema";
import {
  isCustomFieldValueEmpty,
  validateCustomFieldValue,
} from "../task/validate-task-fields";
import {
  findNewHiddenPicks,
  isChoiceType,
  readHiddenOptions,
  readOptions,
} from "./choice-options";

type Field = Pick<
  typeof customFieldDefinitionTable.$inferSelect,
  "name" | "type" | "required" | "options" | "hiddenOptions"
>;

function activityValue(value: string | null, type: string) {
  return value === null || isCustomFieldValueEmpty(value, type) ? null : value;
}

export function validateValueChange(
  field: Field,
  current: string | null,
  value: string,
) {
  const { type } = field;
  const oldValue = activityValue(current, type);
  const newValue = activityValue(value, type);
  if (newValue === null) {
    if (field.required) {
      throw new HTTPException(400, {
        message: "This custom field is required",
      });
    }
    return { oldValue, newValue };
  }

  if (type === "date" || type === "number") {
    const error = validateCustomFieldValue(value, type, field.name);
    if (error) throw new HTTPException(400, { message: error });
  }
  if (type === "boolean" && value !== "true" && value !== "false") {
    throw new HTTPException(400, { message: "Value must be true or false" });
  }
  if (isChoiceType(type)) {
    const options = readOptions(field.options);
    if (type === "dropdown" && !options.includes(value)) {
      throw new HTTPException(400, {
        message: "Invalid option for this custom field",
      });
    }
    if (type === "multiselect") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        throw new HTTPException(400, {
          message: "Value must be a valid JSON array",
        });
      }
      if (!Array.isArray(parsed)) {
        throw new HTTPException(400, {
          message: "Value must be a JSON array",
        });
      }
      if (parsed.some((v) => typeof v !== "string" || !options.includes(v))) {
        throw new HTTPException(400, {
          message: "Invalid option(s) for this custom field",
        });
      }
    }
    const hidden = readHiddenOptions(field.hiddenOptions, options);
    if (findNewHiddenPicks(value, current, type, hidden).length > 0) {
      throw new HTTPException(400, {
        message: "Hidden options can't be selected",
      });
    }
  }
  return { oldValue, newValue };
}
