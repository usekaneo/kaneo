import { client } from "@kaneo/libs";
import { requireRecordList } from "@/fetchers/require-record-list";
import { HttpError } from "@/lib/http-error";
import { getApiUrl } from "./get-api-url";

const endpoint = client["calendar-feed"].project[":projectId"];

export async function getCalendarFeeds(projectId: string) {
  const response = await endpoint.$get({ param: { projectId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return requireRecordList(await response.json());
}

export async function getCalendarLabels(projectId: string) {
  const response = await endpoint.labels.$get({ param: { projectId } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return requireRecordList(await response.json());
}

export async function createCalendarFeed(
  projectId: string,
  labelIds: string[],
  timeZone: string,
) {
  const response = await endpoint.$post({
    param: { projectId },
    json: { labelIds, timeZone },
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export async function revokeCalendarFeed(projectId: string, id: string) {
  const response = await endpoint[":id"].$delete({ param: { projectId, id } });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}

export function getCalendarFeedUrl(token: string) {
  return new URL(
    getApiUrl(`/calendar-feed/${encodeURIComponent(token)}/calendar.ics`),
    window.location.origin,
  ).href;
}
