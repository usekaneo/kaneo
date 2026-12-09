import { publishEvent } from "../events";
import type { milestoneTable } from "../database/schema";

export type Milestone = typeof milestoneTable.$inferSelect;

export type MilestoneChangedEvent = {
  projectId: string;
  action: "created" | "updated" | "deleted";
  milestone: Pick<
    Milestone,
    "id" | "title" | "description" | "dueDate" | "state"
  >;
  /** Set on a rename, so a provider can find the milestone under its old title. */
  previousTitle?: string;
  /** On delete: the provider ids the milestone was linked to, by integration. */
  externalIds?: Record<string, string>;
  /** The integration that reported the change; it is not sent back there. */
  sourceIntegrationId?: string;
};

export async function publishMilestoneChanged(event: MilestoneChangedEvent) {
  await publishEvent("milestone.changed", event);
  await publishEvent("project.updated", { projectId: event.projectId });
}
