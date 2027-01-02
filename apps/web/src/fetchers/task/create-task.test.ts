import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import createTask from "./create-task";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  getTask: vi.fn(),
  getRelations: vi.fn(),
}));

vi.mock("./get-task", () => ({ default: mocks.getTask }));
vi.mock("../task-relation/get-task-relations", () => ({
  default: mocks.getRelations,
}));

vi.mock("@kaneo/libs", () => ({
  client: {
    task: {
      ":projectId": {
        $post: mocks.post,
      },
    },
  },
}));

describe("createTask", () => {
  beforeEach(() => {
    mocks.post.mockReset();
    mocks.getTask.mockReset();
    mocks.getRelations.mockReset();
    mocks.post.mockResolvedValue({
      ok: true,
      json: async () => ({ id: "task-1" }),
    });
  });

  it("omits assignees from an unassigned task", async () => {
    await createTask(
      "Unassigned task",
      "",
      "project-1",
      [],
      "to-do",
      undefined,
      undefined,
      "no-priority",
    );

    expect(mocks.post.mock.calls[0][0].json).not.toHaveProperty("assigneeIds");
  });

  it("sends the selected assignees, due day and picker time zone", async () => {
    const due = new Date(2026, 11, 1);
    await createTask(
      "Due task",
      "",
      "project-1",
      ["user-1", "user-2"],
      "to-do",
      undefined,
      due,
      "low",
    );
    expect(mocks.post).toHaveBeenCalledWith({
      param: { projectId: "project-1" },
      json: expect.objectContaining({
        assigneeIds: ["user-1", "user-2"],
        dueDate: due.toISOString(),
        dueDateTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    });
  });

  it("confirms a conflicting creation ID belongs to the intended parent", async () => {
    mocks.post.mockResolvedValue({
      ok: false,
      status: 409,
      text: async () => "Already exists",
    });
    mocks.getTask.mockResolvedValue({ id: "child", projectId: "project-1" });
    mocks.getRelations.mockResolvedValue([
      {
        sourceTaskId: "parent",
        targetTaskId: "child",
        relationType: "subtask",
      },
    ]);
    const create = () =>
      createTask(
        "Child",
        "",
        "project-1",
        undefined,
        "to-do",
        undefined,
        undefined,
        "no-priority",
        undefined,
        undefined,
        undefined,
        "parent",
        "child",
      );
    await expect(create()).resolves.toMatchObject({ id: "child" });
    mocks.getRelations.mockResolvedValue([]);
    await expect(create()).rejects.toThrow("Already exists");
  });
});
