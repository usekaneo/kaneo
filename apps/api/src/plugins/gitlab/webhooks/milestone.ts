import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../../database";
import { milestoneTable } from "../../../database/schema";
import createMilestone from "../../../milestone/controllers/create-milestone";
import deleteMilestone from "../../../milestone/controllers/delete-milestone";
import updateMilestone from "../../../milestone/controllers/update-milestone";
import { findAllIntegrationsByGitlabProject } from "../services/integration-lookup";
import { fromGitlabDueDate, toGitlabDueDate } from "../utils/milestones";
import type { GitlabWebhookProject } from "../utils/payload";
import { baseUrlFromProjectWebUrl } from "../utils/webhook-project";

type MilestonePayload = {
  object_attributes: {
    id: number;
    title: string;
    description?: string | null;
    state?: string;
    due_date?: string | null;
    project_id?: number | null;
    group_id?: number | null;
    action?: string;
  };
  changes?: {
    title?: { previous?: string | null; current?: string | null };
  };
  project?: GitlabWebhookProject;
};

async function findByTitle(projectId: string, title: string) {
  return db.query.milestoneTable.findFirst({
    where: and(
      eq(milestoneTable.projectId, projectId),
      eq(milestoneTable.title, title),
    ),
  });
}

/** Mirrors a GitLab project milestone's create, edit, close, reopen or delete. */
export async function handleGitlabMilestone(
  payload: MilestonePayload,
  integrationId?: string,
) {
  const attributes = payload.object_attributes;
  const { project } = payload;
  // Group milestones have no project and are not synced.
  if (!project || !attributes.title || attributes.group_id) return;

  const baseUrl = baseUrlFromProjectWebUrl(
    project.web_url,
    project.path_with_namespace,
  );
  if (!baseUrl) return;

  const integrations = await findAllIntegrationsByGitlabProject(
    baseUrl,
    project.path_with_namespace,
    integrationId,
  );

  const previousTitle = payload.changes?.title?.previous ?? undefined;
  const fields = {
    title: attributes.title,
    description: attributes.description || null,
    dueDate: fromGitlabDueDate(attributes.due_date),
    state: attributes.state === "closed" ? "closed" : "active",
  } as const;

  for (const integration of integrations) {
    const projectId = integration.projectId;
    const source = { sourceIntegrationId: integration.id };
    try {
      const existing =
        (previousTitle ? await findByTitle(projectId, previousTitle) : null) ??
        (await findByTitle(projectId, attributes.title));

      if (attributes.action === "delete") {
        if (existing) await deleteMilestone(existing.id, source);
        continue;
      }

      if (!existing) {
        await createMilestone(projectId, fields, source);
        continue;
      }

      const changes = {
        ...(existing.title !== fields.title && { title: fields.title }),
        ...((existing.description ?? null) !== fields.description && {
          description: fields.description,
        }),
        ...(toGitlabDueDate(existing.dueDate) !== fields.dueDate && {
          dueDate: fields.dueDate,
        }),
        ...(existing.state !== fields.state && { state: fields.state }),
      };
      // An unchanged milestone is usually the echo of Kaneo's own write.
      if (Object.keys(changes).length === 0) continue;
      await updateMilestone(existing.id, changes, source);
    } catch (error) {
      if (error instanceof HTTPException && error.status === 409) {
        console.warn("GitLab milestone title is already used in Kaneo", {
          integrationId: integration.id,
          title: attributes.title,
        });
        continue;
      }
      console.error("GitLab milestone webhook failed for integration", {
        integrationId: integration.id,
        milestoneId: attributes.id,
        error,
      });
    }
  }
}
