import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { SetCustomFieldValueRequest } from "@/fetchers/custom-field/set-custom-field-value";
import setCustomFieldValue from "@/fetchers/custom-field/set-custom-field-value";
import { invalidateTaskFieldChange } from "@/lib/invalidate-project-field-values";

type FieldEdit = Pick<SetCustomFieldValueRequest, "fieldId" | "value">;

function useSetCustomFieldValue(taskId: string, projectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    // Both the property panel and the task chips can edit the same field.
    scope: { id: `custom-field-values:${taskId}` },
    mutationFn: ({ fieldId, value }: FieldEdit) =>
      setCustomFieldValue({ taskId, fieldId, value }),
    onSuccess: () => {
      invalidateTaskFieldChange(queryClient, projectId, taskId);
    },
  });
}

export default useSetCustomFieldValue;
