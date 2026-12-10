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
      assigneeId: "assignee-1",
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
    select: vi.fn(() => ({
      from: (table: unknown) => {
        if (table === projectTable) {
          return {
            innerJoin: () => ({
              where: () => ({
                for: async () => (state.task ? [state.task] : []),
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
              return state.user ? [state.user] : [];
            },
          };
        }
        throw new Error("Unexpected table selected inside transaction");
      },
    })),
    insert: vi.fn((table: unknown) => {
      if (table !== activityTable) {
        throw new Error("Unexpected table inserted inside transaction");
      }
      return {
        values: () => ({
          returning: async () => [state.activity],
        }),
      };
    }),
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
    tx,
    db,
    publishEvent: vi.fn(),
    createNotification: vi.fn(),
    dispatchNotification: vi.fn(),
    findInaccessibleProjectIds: vi.fn(),
    parseMentionIds: vi.fn(),
  };
});

vi.mock("../../database", async () => ({
  default: mocks.db,
}));

vi.mock("../../events", () => ({
  publishEvent: mocks.publishEvent,
}));

vi.mock("../../notification/controllers/create-notification", () => ({
  default: mocks.createNotification,
  dispatchNotification: mocks.dispatchNotification,
}));

vi.mock("../../project-access/find-inaccessible-project-ids", () => ({
  findInaccessibleProjectIds: mocks.findInaccessibleProjectIds,
}));

vi.mock("../../utils/parse-mentions", () => ({
  parseMentionIds: mocks.parseMentionIds,
}));

import createComment, { publishCommentCreated } from "./create-comment";

beforeEach(() => {
  mocks.state.failUserLookup = false;
  mocks.publishEvent.mockResolvedValue(undefined);
  mocks.createNotification.mockResolvedValue(undefined);
  mocks.findInaccessibleProjectIds.mockResolvedValue([]);
  mocks.parseMentionIds.mockReturnValue([]);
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
    mocks.parseMentionIds.mockReturnValue(["mentioned-1"]);
    mocks.publishEvent.mockRejectedValueOnce(new Error("bus down"));
    mocks.createNotification
      .mockRejectedValueOnce(new Error("mention failed"))
      .mockRejectedValueOnce(new Error("assignee failed"));

    const result = await createComment(
      "task-1",
      "author-1",
      "Hey @[mentioned-1]",
    );

    expect(result).toEqual(mocks.state.activity);
    expect(mocks.createNotification).toHaveBeenCalledTimes(2);
    expect(errorSpy.mock.calls).toEqual([
      ["Failed to publish comment.created event"],
      ["Failed to create mention notification"],
      ["Failed to create assignee notification"],
    ]);
  });
});

describe("publishCommentCreated", () => {
  it("propagates delivery failures to the Assistant's retry path", async () => {
    const notification = { id: "notification-1", userId: "assignee-1" };
    const recorded = {
      activity: mocks.state.activity as typeof activityTable.$inferSelect,
      projectId: "project-1",
      workspaceId: "workspace-1",
      summary: "Comment summary",
      notifications: [notification],
    };
    mocks.dispatchNotification.mockRejectedValueOnce(
      new Error("delivery down"),
    );

    await expect(publishCommentCreated(recorded)).rejects.toThrow(
      "delivery down",
    );
    expect(mocks.dispatchNotification).toHaveBeenCalledWith(notification);
  });
});
