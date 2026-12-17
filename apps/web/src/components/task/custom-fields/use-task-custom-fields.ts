import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CustomFieldDefinition } from "@/components/project/custom-fields/types";
import useSetCustomFieldValue from "@/hooks/mutations/custom-field/use-set-custom-field-value";
import useGetCustomFieldValuesByTask from "@/hooks/queries/custom-field/use-get-custom-field-values-by-task";
import useGetCustomFieldsByProject from "@/hooks/queries/custom-field/use-get-custom-fields-by-project";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { toast } from "@/lib/toast";

type StoredValue = { fieldId: string; value: string | null };

const NO_FIELDS: CustomFieldDefinition[] = [];
const NO_VALUES: StoredValue[] = [];

export function useTaskCustomFields(taskId: string, projectId: string) {
  const { t } = useTranslation();
  const { data: fields = NO_FIELDS } = useGetCustomFieldsByProject(
    projectId,
  ) as {
    data: CustomFieldDefinition[] | undefined;
  };
  const { data: stored = NO_VALUES } = useGetCustomFieldValuesByTask(
    taskId,
  ) as {
    data: StoredValue[] | undefined;
  };
  const { mutateAsync: setCustomFieldValue } = useSetCustomFieldValue(
    taskId,
    projectId,
  );
  const { canUpdateTasks } = useWorkspacePermission();
  const [pending, setPending] = useState<Record<string, { value: string }>>({});
  const [seenStored, setSeenStored] = useState(stored);

  const storedValues = useMemo(
    () =>
      Object.fromEntries(
        stored.map((entry) => [entry.fieldId, entry.value ?? ""]),
      ) as Record<string, string>,
    [stored],
  );

  if (stored !== seenStored) {
    setSeenStored(stored);
    setPending((current) =>
      Object.fromEntries(
        Object.entries(current).filter(
          ([fieldId, edit]) => storedValues[fieldId] !== edit.value,
        ),
      ),
    );
  }

  const values = useMemo(() => {
    const result = { ...storedValues };
    for (const [id, edit] of Object.entries(pending)) result[id] = edit.value;
    return result;
  }, [storedValues, pending]);

  const save = async (field: CustomFieldDefinition, input: string) => {
    const value = input.trim();
    if (!taskId || value === (values[field.id] ?? "")) return;
    const edit = { value };
    setPending((current) => ({ ...current, [field.id]: edit }));
    try {
      await setCustomFieldValue({ fieldId: field.id, value });
    } catch (error) {
      setPending((current) => {
        if (current[field.id] !== edit) return current;
        const { [field.id]: _, ...rest } = current;
        return rest;
      });
      toast.error(
        error instanceof Error
          ? error.message
          : t("tasks:customFields.saveError", { field: field.name }),
      );
    }
  };

  return { fields, values, save, canEdit: canUpdateTasks() };
}
