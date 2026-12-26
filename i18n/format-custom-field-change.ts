type FieldFormatters = {
  date: (value: string) => string;
  checkbox: (checked: boolean) => string;
};

function displayValue(
  type: unknown,
  raw: string | null,
  format: FieldFormatters,
) {
  if (!raw?.trim()) return null;
  if (type === "boolean" && (raw === "true" || raw === "false")) {
    return format.checkbox(raw === "true");
  }
  if (type === "date") return format.date(raw) || raw;
  if (type === "multiselect") {
    try {
      const options: unknown = JSON.parse(raw);
      if (
        Array.isArray(options) &&
        options.every((item) => typeof item === "string")
      ) {
        return options.join(", ") || null;
      }
    } catch {
      // Older values can be plain comma-separated labels.
    }
  }
  return raw;
}

// Use the snapshot, even if the field or its options have since been renamed or removed.
export function formatCustomFieldChange(
  data: unknown,
  format: FieldFormatters,
) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const { fieldName, fieldType, oldValue, newValue } = data as Record<
    string,
    unknown
  >;
  // A missing value would otherwise look like a set or clear.
  if (
    typeof fieldName !== "string" ||
    !fieldName.trim() ||
    (oldValue !== null && typeof oldValue !== "string") ||
    (newValue !== null && typeof newValue !== "string")
  ) {
    return null;
  }

  const from = displayValue(fieldType, oldValue, format);
  const to = displayValue(fieldType, newValue, format);
  return from || to ? { field: fieldName, from, to } : null;
}
