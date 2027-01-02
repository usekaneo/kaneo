import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";
import type { ImportIssuesTarget } from "@/types/import-issues-target";

async function importGiteaIssues(json: ImportIssuesTarget) {
  const response = await client["gitea-integration"]["import-issues"].$post({
    json,
  });

  if (!response.ok) {
    throw await HttpError.fromResponse(response);
  }

  return response.json();
}

export default importGiteaIssues;
