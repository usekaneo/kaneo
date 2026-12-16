import { useMemo } from "react";
import type { CustomFieldDefinition } from "@/components/project/custom-fields/types";
import useGetCustomFieldFilterValues from "@/hooks/queries/custom-field/use-get-custom-field-filter-values";
import useGetCustomFieldsByProject from "@/hooks/queries/custom-field/use-get-custom-fields-by-project";
import useGetLabelsByWorkspace from "@/hooks/queries/label/use-get-labels-by-workspace";
import { useGetActiveWorkspaceUsers } from "@/hooks/queries/workspace-users/use-get-active-workspace-users";

export type TaskFilterOptions = Omit<
  ReturnType<typeof useTaskFilterOptions>,
  "filterValuesForMigration"
>;

/** Without a project (cross-project boards) only members and labels load. */
export function useTaskFilterOptions(
  projectId: string | undefined,
  workspaceId: string,
) {
  const { data: users } = useGetActiveWorkspaceUsers(workspaceId);
  const { data: labels = [] } = useGetLabelsByWorkspace(workspaceId);
  const { data: rawCustomFields = [] } = useGetCustomFieldsByProject(
    projectId ?? "",
  );
  const {
    data: filterValues = [],
    isFetching,
    isSuccess,
  } = useGetCustomFieldFilterValues(projectId ?? "");

  const customFields = useMemo<CustomFieldDefinition[]>(
    () =>
      rawCustomFields.map((field, index) => ({
        ...field,
        type: field.type as CustomFieldDefinition["type"],
        options: Array.isArray(field.options)
          ? (field.options as string[])
          : null,
        position: index,
      })),
    [rawCustomFields],
  );

  const usedCustomFieldValues = useMemo<Record<string, string[]>>(
    () => Object.fromEntries(filterValues.map((f) => [f.fieldId, f.values])),
    [filterValues],
  );

  return {
    members: users?.members ?? [],
    labels,
    customFields,
    usedCustomFieldValues,
    // A failed lookup cannot disambiguate a saved literal from a combination.
    filterValuesForMigration:
      isSuccess && !isFetching ? usedCustomFieldValues : null,
  };
}
