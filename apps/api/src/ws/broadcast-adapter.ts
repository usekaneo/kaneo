type ProjectMessageType =
  | "COMMENT_UPDATED"
  | "PROJECT_MEMBERS_UPDATED"
  | "PROJECT_MOVED"
  | "PROJECT_UPDATED"
  | "TASK_CREATED"
  | "TASK_DELETED"
  | "TASK_LABEL_UPDATED"
  | "TASK_MOVED"
  | "TASK_RELATION_UPDATED"
  | "TASK_UPDATED";

type ProjectMessageFields = {
  projectId: string;
  taskId?: string;
  sourceTaskId?: string;
  targetTaskId?: string;
  linksChanged?: boolean;
  taskTitleChanged?: boolean;
};

export type ProjectBroadcastMessage = ProjectMessageFields &
  (
    | { type: ProjectMessageType }
    | {
        type: "TASKS_REORDERED";
        tasks: Array<{ id: string; position: number | null; status?: string }>;
      }
  );

export type BroadcastMessage = {
  projectId: string;
  message: ProjectBroadcastMessage;
  excludeInitiatorId?: string;
  authorizationBatch?: string;
};

export type UserBroadcastMessage = {
  type: string;
  [key: string]: unknown;
};

export type UserBroadcast = {
  userId: string;
  message: UserBroadcastMessage;
  origin?: string;
};

export type BroadcastAdapter = {
  /** Publish a message to all instances watching this project */
  publish(msg: BroadcastMessage): Promise<void>;

  publishToUser(msg: UserBroadcast): Promise<void>;

  /** Subscribe to messages for delivery to local connections */
  subscribe(
    handler: (msg: BroadcastMessage) => void | Promise<void>,
  ): Promise<void>;

  subscribeToUser(
    handler: (msg: UserBroadcast) => void | Promise<void>,
    onRecovery?: () => Promise<void>,
  ): Promise<void>;

  /** Cleanup on shutdown */
  shutdown(): Promise<void>;
};
