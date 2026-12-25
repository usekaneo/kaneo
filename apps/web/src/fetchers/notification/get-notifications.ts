import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";

async function getNotifications(workspaceId?: string) {
  const response = await client.notification.$get({ query: { workspaceId } });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(await response.json());
}

export default getNotifications;
