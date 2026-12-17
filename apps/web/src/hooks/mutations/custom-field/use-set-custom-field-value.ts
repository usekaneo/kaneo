import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { SetCustomFieldValueRequest } from "@/fetchers/custom-field/set-custom-field-value";
import setCustomFieldValue from "@/fetchers/custom-field/set-custom-field-value";
import { invalidateProjectFieldValues } from "@/lib/invalidate-project-field-values";

type FieldEdit = Pick<SetCustomFieldValueRequest, "fieldId" | "value">;

function useSetCustomFieldValue(taskId: string, projectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    // Both the property panel and the task chips can edit the same field.
    scope: { id: `custom-field-values:${taskId}` },
    mutationFn: ({ fieldId, value }: FieldEdit) =>
      setCustomFieldValue({ taskId, fieldId, value }),
    onSuccess: () => {
      invalidateProjectFieldValues(queryClient, projectId);
      void queryClient.invalidateQueries({
        queryKey: ["custom-field-values", taskId],
      });
      void queryClient.invalidateQueries({ queryKey: ["tasks", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["task", taskId] });
    },
  });
}

export default useSetCustomFieldValue;
