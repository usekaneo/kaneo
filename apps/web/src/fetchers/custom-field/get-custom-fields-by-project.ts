import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { isStringList } from "@/lib/value-guards";
import { HttpError } from "@/lib/http-error";

async function getCustomFieldsByProject({ projectId }: { projectId: string }) {
  const response = await client["custom-field"].project[":projectId"].$get({
    param: { projectId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(
    await response.json(),
    (field) =>
      typeof field.id === "string" &&
      typeof field.name === "string" &&
      typeof field.type === "string" &&
      (field.defaultValue == null || typeof field.defaultValue === "string") &&
      (field.options == null || isStringList(field.options)) &&
      (field.hiddenOptions == null || isStringList(field.hiddenOptions)),
  );
}

export default getCustomFieldsByProject;
