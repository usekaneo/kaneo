import { DatePickerSheet, TextInputSheet } from "@/components/pickers";
import { MultiSelectSheet, OptionSheet } from "@/components/sheet";
import type { CustomFieldDefinition } from "@/lib/api/types";
import { toIsoDay } from "@/lib/format";
import { fieldOptions } from "./field-options";

export function CustomFieldPicker({
  field,
  value,
  noneLabel,
  draft = false,
  onChange,
  onClose,
}: {
  field: CustomFieldDefinition | null;
  value: string | null | undefined;
  noneLabel: string;
  draft?: boolean;
  onChange: (fieldId: string, value: string) => void;
  onClose: () => void;
}) {
  const title = field?.name ?? "";
  const options = fieldOptions(field?.options);
  const save = (next: string) => {
    if (field) onChange(field.id, next);
  };

  return (
    <>
      <DatePickerSheet
        visible={field?.type === "date"}
        onClose={onClose}
        title={title}
        value={value}
        onPick={(day) => save(day ? toIsoDay(day) : "")}
      />
      <OptionSheet
        visible={field?.type === "dropdown"}
        onClose={onClose}
        title={title}
        selected={value ?? ""}
        options={[
          { value: "", label: noneLabel },
          ...options.map((option) => ({ value: option, label: option })),
        ]}
        onSelect={save}
      />
      <MultiSelectSheet
        visible={field?.type === "multiselect"}
        onClose={onClose}
        title={title}
        options={options}
        selected={fieldOptions(value)}
        onSave={(values) => save(JSON.stringify(values))}
      />
      <TextInputSheet
        visible={field?.type === "text" || field?.type === "number"}
        onClose={onClose}
        title={title}
        initial={value ?? ""}
        multiline={field?.type === "text"}
        keyboardType={field?.type === "number" ? "decimal-pad" : "default"}
        validate={(text) => draft || !field?.required || text.trim().length > 0}
        onSubmit={save}
      />
    </>
  );
}
