import type { IntegrationPlugin } from "../types";
import { validateGitlabConfig } from "./config";
import { handleTaskCommentCreated } from "./events/task-comment-created";
import { handleTaskCreated } from "./events/task-created";
import { handleMilestoneChanged } from "./events/milestone-changed";
import { handleTaskMilestoneChanged } from "./events/task-milestone-changed";
import { handleTaskDescriptionChanged } from "./events/task-description-changed";
import { handleTaskPriorityChanged } from "./events/task-priority-changed";
import { handleTaskStatusChanged } from "./events/task-status-changed";
import { handleTaskTitleChanged } from "./events/task-title-changed";

export const gitlabPlugin: IntegrationPlugin = {
  type: "gitlab",
  name: "GitLab",
  onTaskCreated: handleTaskCreated,
  onTaskStatusChanged: handleTaskStatusChanged,
  onTaskPriorityChanged: handleTaskPriorityChanged,
  onTaskTitleChanged: handleTaskTitleChanged,
  onTaskDescriptionChanged: handleTaskDescriptionChanged,
  onTaskCommentCreated: handleTaskCommentCreated,
  onTaskMilestoneChanged: handleTaskMilestoneChanged,
  onMilestoneChanged: handleMilestoneChanged,
  validateConfig: validateGitlabConfig,
};
