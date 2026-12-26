import { formatCustomFieldChange } from "@i18n/format-custom-field-change";
import { formatDateMedium } from "@/lib/format";

type Translate = (key: string, options?: Record<string, unknown>) => string;

export function describeCustomFieldChange(
  data: unknown,
  fallback: string | null,
  t: Translate,
) {
  const change = formatCustomFieldChange(data, {
    date: formatDateMedium,
    checkbox: (checked) =>
      checked
        ? t("settings:customFields.checked")
        : t("settings:customFields.unchecked"),
  });
  if (!change) return fallback || t("activity:updatedCustomField");
  if (!change.to) return t("activity:clearedCustomField", change);
  return change.from
    ? t("activity:changedCustomField", change)
    : t("activity:setCustomField", change);
}
