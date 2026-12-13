export type ProjectEventBase = {
  workspaceId: string;
  projectId: string;
  actorId: string | null;
};

export type TaskEventBase = ProjectEventBase & {
  taskId: string;
};

type Change<T> = {
  from: T;
  to: T;
};

// taskId is the relation's source task.
type TaskRelation = {
  relationId: string;
  relatedTaskId: string;
  relationType: string;
};

type TaskLabel = {
  labelId: string;
  name: string;
  color: string;
};

export type PluginEventMap = {
  "task.created": TaskEventBase & {
    title: string;
    status: string;
    priority: string | null;
    number: number | null;
  };
  "task.status_changed": TaskEventBase & Change<string>;
  "task.priority_changed": TaskEventBase & Change<string | null>;
  "task.title_changed": TaskEventBase & Change<string>;
  "task.description_changed": TaskEventBase;
  "task.due_date_changed": TaskEventBase & Change<string | null>;
  "task.assignee_changed": TaskEventBase & Change<string | null>;
  "task.moved": TaskEventBase & {
    fromProjectId: string;
    toProjectId: string;
  };
  "task.deleted": TaskEventBase & { title: string };
  "task.relation_created": TaskEventBase & TaskRelation;
  "task.relation_deleted": TaskEventBase & TaskRelation;
  "task.label_added": TaskEventBase & TaskLabel;
  "task.label_removed": TaskEventBase & TaskLabel;
  "comment.created": TaskEventBase & {
    commentId: string;
    content: string;
  };
  "project.moved": ProjectEventBase & {
    fromWorkspaceId: string;
    toWorkspaceId: string;
  };
};

export type PluginEventName = keyof PluginEventMap;

export type PluginEvent<E extends PluginEventName = PluginEventName> = {
  [K in E]: PluginEventMap[K] & { type: K };
}[E];
