import { parseMultiselect } from "@/components/custom-fields/parse-multiselect";
import type { CustomFieldDefinition } from "@/components/project/custom-fields/types";
import type { BoardFilters } from "@/hooks/use-task-filters";
import { customFieldSubjectId } from "./filter-subject-id";
import { setSubjectNegated } from "./set-subject-negated";

// The old menu stored serialized arrays. The new one stores individual labels,
// which may themselves be valid JSON. Decode only unversioned selections.
function legacyChoices(value: string): string[] | undefined {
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
}

function expandFieldChoices(
  selected: string[],
  field: CustomFieldDefinition,
  taskValues: Record<string, string[]> | null,
) {
  const options = new Set(field.options);
  let used: Set<string> | undefined;

  function resolve(value: string) {
    const choices = legacyChoices(value);
    if (!choices) return [value];
    if (!options.has(value)) return choices;

    // A former dropdown can have a literal label like '["A"]' or '[]'.
    const known = choices.filter((choice) => options.has(choice));
    if (!known.length) return [value];
    if (known.length < choices.length) return choices; // Keep deleted choices.

    // Wait for task values only when both interpretations are possible.
    // Prefer the old combination unless only the literal matches tasks.
    if (!taskValues) return;
    used ??= new Set((taskValues[field.id] ?? []).flatMap(parseMultiselect));
    return used.has(value) && !choices.some((choice) => used?.has(choice))
      ? [value]
      : choices;
  }

  const expanded = new Set<string>();
  for (const value of selected) {
    const choices = resolve(value);
    if (!choices) return;
    for (const choice of choices) expanded.add(choice);
  }
  return [...expanded];
}

export function expandMultiselectFilters(
  filters: BoardFilters,
  fields: CustomFieldDefinition[],
  taskValues: Record<string, string[]> | null = {},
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
    const expanded = expandFieldChoices(selected, field, taskValues);
    if (!expanded) return;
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
