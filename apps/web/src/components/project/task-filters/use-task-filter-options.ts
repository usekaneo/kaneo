import { useQueryClient } from "@tanstack/react-query";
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
  const client = useQueryClient();
  const { data: users } = useGetActiveWorkspaceUsers(workspaceId);
  const { data: labels = [] } = useGetLabelsByWorkspace(workspaceId);
  const { data: rawCustomFields = [] } = useGetCustomFieldsByProject(
    projectId ?? "",
  );
  const choices = useGetCustomFieldFilterValues(projectId ?? "");
  const { data: filterValues = [] } = choices;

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
    // Between a cancelled read and the end of a burst, the old choices
    // are still visible but cannot safely disambiguate a saved literal.
    filterValuesForMigration:
      customFields.some((field) => field.type === "multiselect") &&
      choices.isSuccess &&
      !choices.isFetching &&
      client.getQueryState(["custom-field-filter-values", projectId])
        ?.isInvalidated === false
        ? usedCustomFieldValues
        : null,
  };
}
