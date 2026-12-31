import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

async function getColumns(projectId: string) {
  const response = await client.column[":projectId"].$get({
    param: { projectId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(
    await response.json(),
    (column) =>
      typeof column.id === "string" &&
      typeof column.slug === "string" &&
      typeof column.name === "string" &&
      typeof column.isFinal === "boolean",
  );
}

export default getColumns;
