import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { expect, it } from "vite-plus/test";
import useGetCachedCustomFieldValues from "./use-get-all-custom-field-values-by-project";
import type { CustomFieldValue } from "./use-get-custom-field-values-by-project";

const fieldValue: CustomFieldValue = {
  id: "value-1",
  taskId: "unopened-task",
  fieldId: "size",
  value: "L",
  fieldName: "Size",
  fieldPosition: 0,
  fieldType: "dropdown",
  fieldOptions: ["S", "L"],
};

it("uses the current project's values even with stale task details", () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(["custom-field-values", "project-1"], [fieldValue]);
  client.setQueryData(["custom-field-values", "project-2"], []);
  client.setQueryData(
    ["custom-field-values", "unopened-task"],
    [{ ...fieldValue, value: "S" }],
  );
  const { result, rerender, unmount } = renderHook(
    (projectId: string) => useGetCachedCustomFieldValues(projectId),
    {
      initialProps: "project-1",
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );

  expect(result.current.getValuesForTask("unopened-task")).toEqual([
    fieldValue,
  ]);
  rerender("project-2");
  expect(result.current.getValuesForTask("unopened-task")).toEqual([]);
  unmount();
  client.clear();
});
