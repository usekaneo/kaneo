import { useQuery } from "@tanstack/react-query";
import getCustomFieldsByProject from "@/fetchers/custom-field/get-custom-fields-by-project";

type CustomFields = Awaited<ReturnType<typeof getCustomFieldsByProject>>;

// Consumers and mutations treat the cached value as a list, so a malformed
// response would take down the whole page.
function toList(fields: CustomFields): CustomFields {
  return Array.isArray(fields) ? fields : [];
}

function useGetCustomFieldsByProject(projectId: string) {
  return useQuery({
    queryKey: ["custom-fields", projectId],
    queryFn: async () => toList(await getCustomFieldsByProject({ projectId })),
    enabled: !!projectId,
  });
}

export default useGetCustomFieldsByProject;
