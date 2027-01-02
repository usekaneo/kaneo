import { Effect, Schema } from "effect";
import { KaneoApi } from "./kaneo-api.js";

const NullableString = Schema.NullOr(Schema.String);

const UpdatedTask = Schema.Struct({
  id: Schema.String,
  projectId: Schema.String,
  number: Schema.NullOr(Schema.Number),
  title: Schema.String,
  status: Schema.String,
  userId: NullableString,
});

const MovedTask = Schema.Struct({
  task: UpdatedTask,
  sourceProjectId: Schema.String,
  destinationProjectId: Schema.String,
});

const CreatedComment = Schema.Struct({
  id: Schema.String,
  taskId: Schema.String,
  content: NullableString,
  createdAt: Schema.String,
});

export const COMMENT_MAX_LENGTH = 10_000;

export const updateTaskStatus = Effect.fnUntraced(function* (
  taskId: string,
  status: string,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "PUT",
    `/api/task/status/${encodeURIComponent(taskId)}`,
    UpdatedTask,
    { body: { status } },
  );
});

export const moveTask = Effect.fnUntraced(function* (
  taskId: string,
  destination: {
    readonly projectId: string;
    readonly status: string | undefined;
  },
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "PUT",
    `/api/task/move/${encodeURIComponent(taskId)}`,
    MovedTask,
    {
      body: {
        destinationProjectId: destination.projectId,
        ...(destination.status === undefined
          ? {}
          : { destinationStatus: destination.status }),
      },
    },
  );
});

export const updateTaskAssignee = Effect.fnUntraced(function* (
  taskId: string,
  userId: string | null,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "PUT",
    `/api/task/assignee/${encodeURIComponent(taskId)}`,
    UpdatedTask,
    { body: { userId } },
  );
});

export const removeTaskAssignee = Effect.fnUntraced(function* (
  taskId: string,
  userId: string,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "DELETE",
    `/api/task/${encodeURIComponent(taskId)}/assignees/${encodeURIComponent(userId)}`,
    UpdatedTask,
  );
});

export const createComment = Effect.fnUntraced(function* (
  taskId: string,
  content: string,
) {
  const api = yield* KaneoApi;
  return yield* api.request(
    "POST",
    `/api/comment/${encodeURIComponent(taskId)}`,
    CreatedComment,
    { body: { content } },
  );
});
