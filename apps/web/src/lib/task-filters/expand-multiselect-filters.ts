import { parseMultiselect } from "@/components/custom-fields/parse-multiselect";
import type { CustomFieldDefinition } from "@/components/project/custom-fields/types";
import type { BoardFilters } from "@/hooks/use-task-filters";
import { customFieldSubjectId } from "./filter-subject-id";
import { setSubjectNegated } from "./set-subject-negated";

// Older menus saved whole JSON arrays as individual filter selections.
export function expandMultiselectFilters(
  filters: BoardFilters,
  fields: CustomFieldDefinition[],
) {
  const { customFields } = filters;
  if (!customFields) return;
  let { negated } = filters;
  let updated = customFields;
  for (const field of fields) {
    const selected = customFields[field.id];
    if (
      field.type !== "multiselect" ||
      !selected?.some((value) => value.startsWith("["))
    )
      continue;
    const options = new Set(field.options);
    const expanded = selected.flatMap((value) => {
      if (options.has(value) || !value.startsWith("[")) return [value];
      const choices = parseMultiselect(value);
      return choices.every((choice) => options.has(choice)) ? choices : [value];
    });
    if (
      expanded.length === selected.length &&
      expanded.every((value, i) => value === selected[i])
    )
      continue;
    if (updated === customFields) updated = { ...customFields };
    if (expanded.length) updated[field.id] = [...new Set(expanded)];
    else {
      delete updated[field.id];
      negated = setSubjectNegated(
        negated,
        customFieldSubjectId(field.id),
        false,
      );
    }
  }
  if (updated !== customFields) {
    return {
      customFields: Object.keys(updated).length ? updated : null,
      negated,
    };
  }
}
