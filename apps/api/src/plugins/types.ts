export type PluginContext = {
  integrationId: string;
  projectId: string;
  config: Record<string, unknown>;
};

export type TaskCreatedEvent = {
  taskId: string;
  projectId: string;
  userId: string;
  title: string;
  description: string | null;
  priority: string | null;
  status: string;
  number: number;
};

export type TaskStatusChangedEvent = {
  sourceIntegrationId?: string;
  taskId: string;
  projectId: string;
  userId: string | null;
  oldStatus: string;
  newStatus: string;
  title: string;
};

export type TaskPriorityChangedEvent = {
  taskId: string;
  projectId: string;
  userId: string | null;
  oldPriority: string;
  newPriority: string;
  title: string;
};

export type TaskTitleChangedEvent = {
  sourceIntegrationId?: string;
  taskId: string;
  projectId: string;
  userId: string | null;
  oldTitle: string;
  newTitle: string;
};

export type TaskDescriptionChangedEvent = {
  sourceIntegrationId?: string;
  taskId: string;
  projectId: string;
  userId: string | null;
  oldDescription: string | null;
  newDescription: string | null;
};

export type TaskMilestoneChangedEvent = {
  sourceIntegrationId?: string;
  taskId: string;
  projectId: string;
  userId: string | null;
  oldMilestoneId: string | null;
  newMilestoneId: string | null;
};

export type MilestoneChangedEvent = {
  sourceIntegrationId?: string;
  projectId: string;
  action: "created" | "updated" | "deleted";
  milestone: {
    id: string;
    title: string;
    description: string | null;
    dueDate: Date | string | null;
    state: "active" | "closed";
  };
  previousTitle?: string;
  externalIds?: Record<string, string>;
};

export type TaskCommentCreatedEvent = {
  taskId: string;
  projectId: string;
  userId: string;
  comment: string;
};

export type TaskDeletedEvent = {
  taskId: string;
  projectId: string;
  userId: string | null;
  title: string;
};

export type TaskMovedEvent = {
  taskId: string;
  projectId: string;
  userId: string | null;
  fromProjectId: string;
  fromProjectName: string;
  toProjectId: string;
  toProjectName: string;
  oldStatus: string;
  newStatus: string;
};

export type TaskDueDateChangedEvent = {
  taskId: string;
  projectId: string;
  userId: string | null;
  title: string;
  oldDueDate: Date | null;
  newDueDate: Date | null;
};

export type TaskAssigneeChangedEvent = {
  taskId: string;
  projectId: string;
  userId: string | null;
  title: string;
  oldAssignee: string | null;
  newAssignee: string | undefined;
  newAssigneeId: string;
};

export type TaskUnassignedEvent = {
  taskId: string;
  projectId: string;
  userId: string | null;
  title: string;
};

export type TaskEvent =
  | TaskCreatedEvent
  | TaskStatusChangedEvent
  | TaskPriorityChangedEvent
  | TaskTitleChangedEvent
  | TaskDescriptionChangedEvent
  | TaskMilestoneChangedEvent
  | MilestoneChangedEvent
  | TaskCommentCreatedEvent
  | TaskDeletedEvent
  | TaskMovedEvent
  | TaskDueDateChangedEvent
  | TaskAssigneeChangedEvent
  | TaskUnassignedEvent;

export type ExternalMetadata = {
  type: "issue" | "pull_request" | "branch";
  id: string;
  externalId: string;
  title: string | null;
  url: string;
  status: string;
  metadata: Record<string, unknown>;
};

export type TaskEventHandler<T extends TaskEvent = TaskEvent> = (
  event: T,
  context: PluginContext,
) => Promise<void>;

export type WebhookHandler = (
  payload: unknown,
  headers: Record<string, string>,
) => Promise<void>;

export type MetadataProvider = (
  taskId: string,
  context: PluginContext,
) => Promise<ExternalMetadata[]>;

export type ConfigValidator = (
  config: unknown,
) => Promise<{ valid: boolean; errors?: string[] }>;

export type IntegrationPlugin = {
  type: string;
  name: string;

  onTaskCreated?: TaskEventHandler<TaskCreatedEvent>;
  onTaskStatusChanged?: TaskEventHandler<TaskStatusChangedEvent>;
  onTaskPriorityChanged?: TaskEventHandler<TaskPriorityChangedEvent>;
  onTaskTitleChanged?: TaskEventHandler<TaskTitleChangedEvent>;
  onTaskDescriptionChanged?: TaskEventHandler<TaskDescriptionChangedEvent>;
  onTaskCommentCreated?: TaskEventHandler<TaskCommentCreatedEvent>;
  onTaskMilestoneChanged?: TaskEventHandler<TaskMilestoneChangedEvent>;
  onMilestoneChanged?: TaskEventHandler<MilestoneChangedEvent>;
  onTaskDeleted?: TaskEventHandler<TaskDeletedEvent>;
  onTaskMoved?: TaskEventHandler<TaskMovedEvent>;
  onTaskDueDateChanged?: TaskEventHandler<TaskDueDateChangedEvent>;
  onTaskAssigneeChanged?: TaskEventHandler<TaskAssigneeChangedEvent>;
  onTaskUnassigned?: TaskEventHandler<TaskUnassignedEvent>;

  handleWebhook?: WebhookHandler;
  getTaskMetadata?: MetadataProvider;
  validateConfig: ConfigValidator;
};
