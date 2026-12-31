import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { isStringList } from "@/lib/value-guards";
import { HttpError } from "@/lib/http-error";

async function getCustomFieldFilterValues(
  { projectId }: { projectId: string },
  signal?: AbortSignal,
) {
  const response = await client["custom-field"].project[":projectId"][
    "filter-values"
  ].$get({ param: { projectId } }, { init: { signal } });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(
    await response.json(),
    (field) => typeof field.fieldId === "string" && isStringList(field.values),
  );
}

export default getCustomFieldFilterValues;
