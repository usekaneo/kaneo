import db from "../../../database";
import {
  linkedExternalId,
  linkMilestone,
} from "../../../milestone/external-links";
import type { MilestoneChangedEvent } from "../../types";
import {
  type createGitlabClient,
  GitlabApiError,
  type GitlabMilestone,
  type GitlabMilestoneInput,
} from "./gitlab-api";

type GitlabClient = ReturnType<typeof createGitlabClient>;
type KaneoMilestone = MilestoneChangedEvent["milestone"];

/** GitLab stores milestone due dates as plain dates. */
export function toGitlabDueDate(value: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

export function fromGitlabDueDate(value: string | null | undefined) {
  return value ? value.slice(0, 10) : null;
}

/** The fields that differ between a Kaneo milestone and its GitLab copy. */
export function gitlabMilestoneChanges(
  gitlab: GitlabMilestone,
  kaneo: KaneoMilestone,
): GitlabMilestoneInput {
  const changes: GitlabMilestoneInput = {};
  if (gitlab.title !== kaneo.title) changes.title = kaneo.title;
  if ((gitlab.description ?? "") !== (kaneo.description ?? ""))
    changes.description = kaneo.description ?? "";
  const dueDate = toGitlabDueDate(kaneo.dueDate);
  if (fromGitlabDueDate(gitlab.due_date) !== dueDate)
    changes.due_date = dueDate;
  if (gitlab.state !== kaneo.state)
    changes.state_event = kaneo.state === "closed" ? "close" : "activate";
  return changes;
}

/** Finds the GitLab milestone with the Kaneo milestone's title, creating it when missing. */
export async function ensureGitlabMilestone(
  client: GitlabClient,
  projectPath: string,
  milestone: KaneoMilestone,
): Promise<GitlabMilestone> {
  const existing = await client.findMilestoneByTitle(
    projectPath,
    milestone.title,
  );
  if (existing) return existing;

  const created = await client.createMilestone(projectPath, {
    title: milestone.title,
    description: milestone.description,
    due_date: toGitlabDueDate(milestone.dueDate),
  });
  // GitLab creates milestones active; closing is a separate update.
  if (milestone.state === "closed") {
    return client.updateMilestone(projectPath, created.id, {
      state_event: "close",
    });
  }
  return created;
}

/** The GitLab milestone with this id, or undefined once GitLab has deleted it. */
export async function findGitlabMilestoneById(
  client: GitlabClient,
  projectPath: string,
  id: string | undefined,
): Promise<GitlabMilestone | undefined> {
  const number = Number(id);
  if (!id || !Number.isInteger(number)) return undefined;
  try {
    return await client.getMilestone(projectPath, number);
  } catch (error) {
    if (error instanceof GitlabApiError && error.status === 404)
      return undefined;
    throw error;
  }
}

/**
 * The GitLab milestone a Kaneo milestone stands for: the linked one, else the
 * one with its title (or previous title), created when GitLab has none. The
 * result is linked, so a later rename on either side still finds it.
 */
export async function resolveGitlabMilestone(
  client: GitlabClient,
  projectPath: string,
  integrationId: string,
  milestone: KaneoMilestone,
  options: { previousTitle?: string; create?: boolean } = {},
): Promise<GitlabMilestone | undefined> {
  const linked = await findGitlabMilestoneById(
    client,
    projectPath,
    await linkedExternalId(db, milestone.id, integrationId),
  );
  const found =
    linked ??
    (options.previousTitle
      ? await client.findMilestoneByTitle(projectPath, options.previousTitle)
      : undefined) ??
    (await client.findMilestoneByTitle(projectPath, milestone.title));
  const gitlab =
    found ??
    (options.create === false
      ? undefined
      : await ensureGitlabMilestone(client, projectPath, milestone));
  if (gitlab && gitlab !== linked) {
    await linkMilestone(db, milestone.id, integrationId, String(gitlab.id));
  }
  return gitlab;
}
