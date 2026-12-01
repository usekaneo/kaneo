import type { MilestoneChangedEvent } from "../../types";
import type {
  createGitlabClient,
  GitlabMilestone,
  GitlabMilestoneInput,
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
