import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { isFieldValue } from "./is-field-value";
import { HttpError } from "@/lib/http-error";

async function getCustomFieldValuesByProject(
  { projectId }: { projectId: string },
  signal?: AbortSignal,
) {
  const response = await client["custom-field"].project[
    ":projectId"
  ].values.$get({ param: { projectId } }, { init: { signal } });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(await response.json(), isFieldValue);
}

export default getCustomFieldValuesByProject;
