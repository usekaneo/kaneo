import type { TaskRecurrence } from "./recurrence";

type TaskLabel = {
  id: string;
  name: string;
  color: string;
};

type TaskExternalLink = {
  id: string;
  taskId: string;
  integrationId: string | null;
  resourceType: string;
  externalId: string;
  url: string;
  title: string | null;
  metadata: Record<string, unknown> | null;
};

type TaskCustomFieldValue = {
  fieldId: string;
  value: string | null;
};

export type TaskAssignee = {
  id: string;
  name: string;
  image: string | null;
};

type Task = {
  id: string;
  title: string;
  number: number | null;
  description: string | null;
  descriptionDeferred?: boolean;
  status: string;
  priority: string | null;
  startDate: string | null;
  dueDate: string | null;
  dueDateTimeZone?: string | null;
  recurrence?: TaskRecurrence | null;
  position: number | null;
  createdAt: string;
  updatedAt?: string;
  /** Everyone assigned; the singular fields below are the first of them. */
  assignees?: TaskAssignee[];
  userId: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeImage?: string | null;
  projectId: string;
  // Set on cross-project boards, where the store's project is synthetic.
  projectSlug?: string | null;
  projectName?: string | null;
  projectIcon?: string | null;
  workspaceId?: string | null;
  columnId?: string | null;
  isSubtask?: boolean;
  subtaskCounts?: { completed: number; total: number };
  subtaskParents?: { id: string; title: string; projectId: string }[];
  labels?: TaskLabel[];
  externalLinks?: TaskExternalLink[];
  customFieldValues?: TaskCustomFieldValue[];
};

export default Task;
