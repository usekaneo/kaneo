import { and, eq } from "drizzle-orm";
import db from "../../database";
import { externalLinkTable } from "../../database/schema";
import { canSyncTask } from "./eligibility";

export async function findLabelSyncIssue(
  taskId: string,
  provider: "github" | "gitea" | "gitlab",
) {
  const links = await db.query.externalLinkTable.findMany({
    columns: {
      id: true,
      taskId: true,
      integrationId: true,
      externalId: true,
      resourceType: true,
    },
    where: and(
      eq(externalLinkTable.taskId, taskId),
      eq(externalLinkTable.resourceType, "issue"),
    ),
    with: {
      integration: {
        columns: { id: true, type: true, isActive: true, config: true },
      },
    },
  });
  const externalLink = links.find(
    (link) =>
      link.resourceType === "issue" &&
      link.integration?.type === provider &&
      link.integration.isActive,
  );
  const integration = externalLink?.integration;
  if (!externalLink || !integration) return null;

  if (!/^\d+$/.test(externalLink.externalId)) return null;
  const issueNumber = Number(externalLink.externalId);
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0) return null;
  if (
    !(await canSyncTask(taskId, integration.id, undefined, integration.config))
  )
    return null;

  try {
    const config: unknown = JSON.parse(integration.config);
    if (!config || typeof config !== "object" || Array.isArray(config))
      return null;
    return {
      externalLink,
      expectedConfig: integration.config,
      issueNumber,
      config,
    };
  } catch {
    return null;
  }
}
