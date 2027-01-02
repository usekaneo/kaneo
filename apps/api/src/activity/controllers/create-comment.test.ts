import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { activityTable, projectTable, userTable } from "../../database/schema";

const mocks = vi.hoisted(() => {
  const state = {
    task: {
      projectId: "project-1",
      title: "Fix flaky check",
      workspaceId: "workspace-1",
    },
    activity: {
      id: "activity-1",
      taskId: "task-1",
      type: "comment",
      userId: "author-1",
      content: "Looks good",
    },
    user: { name: "Ada" },
    failUserLookup: false,
  };

  const tx = {
    select: () => ({
      from: (table: unknown) => {
        if (table === projectTable) {
          return {
            innerJoin: () => ({
              where: () => ({
                for: async () => [state.task],
              }),
            }),
          };
        }
        if (table === userTable) {
          return {
            where: async () => {
              if (state.failUserLookup) {
                throw new Error("connection terminated");
              }
              return [state.user];
            },
          };
        }
        throw new Error("Unexpected table selected inside transaction");
      },
    }),
    insert: (table: unknown) => {
      if (table !== activityTable) {
        throw new Error("Unexpected table inserted inside transaction");
      }
      return {
        values: ({ content }: { content: string }) => ({
          returning: async () => [{ ...state.activity, content }],
        }),
      };
    },
  };

  const db = {
    transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) =>
      callback(tx),
    ),
    select: vi.fn(() => {
      throw new Error("Post-commit db.select should not be called");
    }),
  };

  return {
    state,
    db,
    publishEvent: vi.fn(),
    createNotification: vi.fn(),
  };
});

vi.mock("../../database", () => ({
  default: mocks.db,
}));

vi.mock("../../task/assignees/load-task-assignees", () => ({
  loadTaskAssignees: async () =>
    new Map([
      [
        "task-1",
        ["assignee-1", "author-1", "assignee-2"].map((id) => ({
          id,
          name: id,
          image: null,
        })),
      ],
    ]),
}));

vi.mock("../../events", () => ({
  publishEvent: mocks.publishEvent,
}));

vi.mock("../../notification/controllers/create-notification", () => ({
  default: mocks.createNotification,
}));

import createComment from "./create-comment";

beforeEach(() => {
  mocks.state.failUserLookup = false;
  mocks.publishEvent.mockResolvedValue(undefined);
  mocks.createNotification.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("createComment", () => {
  it("reads author inside the transaction and avoids post-commit queries", async () => {
    const result = await createComment("task-1", "author-1", "Looks good");

    expect(result).toEqual(mocks.state.activity);
    expect(mocks.db.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.db.select).not.toHaveBeenCalled();
    expect(mocks.publishEvent).toHaveBeenCalledWith(
      "comment.created",
      expect.objectContaining({
        id: "activity-1",
        comment: "**Ada** commented:\n> Looks good",
        projectId: "project-1",
        workspaceId: "workspace-1",
      }),
    );
  });

  it("fails before publishing when author lookup inside the transaction fails", async () => {
    mocks.state.failUserLookup = true;

    await expect(
      createComment("task-1", "author-1", "Looks good"),
    ).rejects.toThrow("connection terminated");

    expect(mocks.publishEvent).not.toHaveBeenCalled();
    expect(mocks.createNotification).not.toHaveBeenCalled();
  });

  it("returns the committed comment and logs when post-commit publishEvent or notifications fail", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.publishEvent.mockRejectedValueOnce(new Error("bus down"));
    mocks.createNotification
      .mockRejectedValueOnce(new Error("mention failed"))
      .mockRejectedValueOnce(new Error("assignee failed"))
      .mockResolvedValueOnce(undefined);

    const content = 'Hey <kaneo-mention id="mentioned-1">@Mira</kaneo-mention>';
    const result = await createComment("task-1", "author-1", content);
    expect(result).toEqual({ ...mocks.state.activity, content });
    expect(
      mocks.createNotification.mock.calls.map(([input]) => input.userId),
    ).toEqual(["mentioned-1", "assignee-1", "assignee-2"]);
    expect(errorSpy.mock.calls).toEqual([
      ["Failed to publish comment.created event"],
      ["Failed to create mention notification"],
      ["Failed to create assignee notification"],
    ]);
  });
});
