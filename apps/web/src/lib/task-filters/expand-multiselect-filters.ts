import type { CustomFieldDefinition } from "@/components/project/custom-fields/types";
import type { BoardFilters } from "@/hooks/use-task-filters";
import { customFieldSubjectId } from "./filter-subject-id";
import { setSubjectNegated } from "./set-subject-negated";

// The old menu stored serialized arrays. The new one stores individual labels,
// which may themselves be valid JSON. Decode only unversioned selections.
function legacyChoices(value: string): string[] {
  try {
    const choices: unknown = JSON.parse(value);
    if (
      Array.isArray(choices) &&
      choices.every((item) => typeof item === "string")
    ) {
      return choices;
    }
  } catch {
    // Older imports may already contain a single plain-text choice.
  }
  return [value];
}

export function expandMultiselectFilters(
  filters: BoardFilters,
  fields: CustomFieldDefinition[],
) {
  if (
    filters.multiselectVersion === 2 ||
    !filters.customFields ||
    !fields.length
  )
    return;
  const updated = { ...filters.customFields };
  let { negated } = filters;
  for (const field of fields) {
    const selected = updated[field.id];
    if (field.type !== "multiselect" || !selected) continue;
    const expanded = [...new Set(selected.flatMap(legacyChoices))];
    if (expanded.length) updated[field.id] = expanded;
    else {
      delete updated[field.id];
      negated = setSubjectNegated(
        negated,
        customFieldSubjectId(field.id),
        false,
      );
    }
  }
  return {
    multiselectVersion: 2 as const,
    customFields: Object.keys(updated).length ? updated : null,
    negated,
  };
}
