import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";
import { isExternalLink } from "./is-external-link";

async function getExternalLinks(taskId: string) {
  const response = await client["external-link"].task[":taskId"].$get({
    param: { taskId },
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return requireRecordList(await response.json(), isExternalLink);
}

export default getExternalLinks;
