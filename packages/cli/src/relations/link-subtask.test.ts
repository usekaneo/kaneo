import { Effect, Layer, Option, Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { KaneoApiLayer } from "../api/kaneo-api.js";
import { resolvedTask as parent } from "../task-view/test-task-view.js";
import type { ResolvedTask } from "../tasks/resolve-task.js";
import {
  captureOutput,
  fakeHttpClient,
  json,
  memoryConfigStore,
  type RecordedRequest,
  type Responder,
  testSession,
} from "../testing/test-layers.js";
import { linkToParent, projectOrParent } from "./link-subtask.js";

function run(parentTask: ResolvedTask | undefined, respond: Responder) {
  const recorded: RecordedRequest[] = [];
  const api = KaneoApiLayer.pipe(
    Layer.provide(
      Layer.mergeAll(
        fakeHttpClient(respond, recorded),
        testSession(),
        memoryConfigStore().layer,
      ),
    ),
  );
  const effect = linkToParent(parentTask, {
    id: "child",
    label: "KAN-9",
    argument: "KAN-9",
  }).pipe(Effect.provide(Layer.mergeAll(api, captureOutput().layer)));
  return { recorded, result: Effect.runPromise(Effect.result(effect)) };
}

describe("linkToParent", () => {
  it("links the new task as a subtask of the parent", async () => {
    const { recorded, result } = run(parent, () =>
      json({
        id: "r1",
        sourceTaskId: "t12",
        targetTaskId: "child",
        relationType: "subtask",
      }),
    );
    expect(await result).toEqual(
      Result.succeed({
        id: "t12",
        ticketId: "KAN-12",
        title: parent.task.title,
        url: parent.url,
      }),
    );
    expect(recorded[0]).toMatchObject({
      method: "POST",
      url: "https://kaneo.test/api/task-relation",
      body: {
        sourceTaskId: "t12",
        targetTaskId: "child",
        relationType: "subtask",
      },
    });
  });

  it("says the task was created but not linked when the link fails", async () => {
    const { result } = run(parent, () =>
      json({ message: "Missing permission" }, 403),
    );
    const outcome = await result;
    expect(Result.isFailure(outcome)).toBe(true);
    if (Result.isFailure(outcome)) {
      expect(outcome.failure).toMatchObject({
        _tag: "InvalidArgument",
        message:
          "Created KAN-9, but could not make it a subtask of KAN-12: Missing permission",
        hint: "Link it with kaneo task relation add KAN-9 subtask-of KAN-12",
      });
    }
  });

  it("does nothing without a parent", async () => {
    const { recorded, result } = run(undefined, () => json({}));
    expect(await result).toEqual(Result.succeed(null));
    expect(recorded).toEqual([]);
  });
});

describe("projectOrParent", () => {
  it("uses the parent project unless -p overrides it", () => {
    expect(projectOrParent(Option.some("MOB"), parent)).toEqual(
      Option.some("MOB"),
    );
    expect(projectOrParent(Option.none(), parent)).toEqual(Option.some("p1"));
  });
});
