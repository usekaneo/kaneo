import { inspect } from "node:util";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

const m = vi.hoisted(() => ({
  findFirst: vi.fn(),
  select: vi.fn(),
  insert: vi.fn(),
  remove: vi.fn(),
  publish: vi.fn(),
  githubRemove: vi.fn(async () => {}),
  giteaRemove: vi.fn(async () => {}),
  githubSync: vi.fn(async () => {}),
  giteaSync: vi.fn(async () => {}),
}));
vi.mock("../../../apps/api/src/database", () => {
  const tx = { select: m.select, insert: m.insert, delete: m.remove };
  return {
    default: {
      ...tx,
      query: { labelTable: { findFirst: m.findFirst } },
      transaction: (work: (tx: unknown) => unknown) => work(tx),
    },
  };
});
vi.mock("../../../apps/api/src/events", () => ({ publishEvent: m.publish }));
vi.mock(
  "../../../apps/api/src/plugins/github/utils/sync-label-to-github",
  () => ({
    removeLabelFromGitHub: m.githubRemove,
    syncLabelToGitHub: m.githubSync,
  }),
);
vi.mock(
  "../../../apps/api/src/plugins/gitea/utils/sync-label-to-gitea",
  () => ({
    removeLabelFromGitea: m.giteaRemove,
    syncLabelToGitea: m.giteaSync,
  }),
);
vi.mock(
  "../../../apps/api/src/plugins/gitlab/utils/sync-label-to-gitlab",
  () => ({
    removeLabelFromGitlab: async () => {},
    syncLabelToGitlab: async () => {},
  }),
);

beforeEach(() => {
  vi.clearAllMocks();
  m.select.mockReset();
});
afterEach(() => vi.restoreAllMocks());

import assignLabelToTask from "../../../apps/api/src/label/controllers/assign-label-to-task";
import unassignLabelFromTask from "../../../apps/api/src/label/controllers/unassign-label-from-task";

const WORKSPACE_LABEL = {
  id: "label-ws-1",
  workspaceLabelId: null,
  name: "bug",
  color: "EF4444",
  createdAt: new Date(),
  updatedAt: new Date(),
  taskId: null,
  workspaceId: "ws-1",
};

const TASK_LABEL = {
  ...WORKSPACE_LABEL,
  id: "label-task-1",
  workspaceLabelId: WORKSPACE_LABEL.id,
  taskId: "task-1",
};

const TASK = {
  id: "task-1",
  projectId: "proj-1",
  workspaceId: "ws-1",
};

function makeSelectMock(rows: unknown[]) {
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    where: () => chain,
    orderBy: () => chain,
    for: async () => rows,
    limit: async () => rows,
  };
  return chain;
}

function mockAssignmentReads(
  label?: typeof WORKSPACE_LABEL | typeof TASK_LABEL,
) {
  m.select
    .mockReturnValueOnce(makeSelectMock([{ ...TASK, allowed: true }]))
    .mockReturnValueOnce(makeSelectMock(label ? [label] : []));
  if (label?.workspaceLabelId)
    m.select.mockReturnValueOnce(makeSelectMock([WORKSPACE_LABEL]));
}

function makeDeleteMock(label: typeof TASK_LABEL) {
  return { where: () => ({ returning: async () => [label] }) };
}

function makeInsertMock(label?: typeof TASK_LABEL) {
  return {
    values: () => ({
      onConflictDoNothing: () => ({
        returning: async () => (label ? [label] : []),
      }),
    }),
  };
}

describe("unassignLabelFromTask", () => {
  it("continues after a provider failure without logging private error details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    m.findFirst.mockResolvedValue(TASK_LABEL);
    m.select.mockReturnValue(makeSelectMock([TASK]));
    m.remove.mockReturnValue(makeDeleteMock(TASK_LABEL));
    m.githubRemove.mockRejectedValueOnce(
      new Error("private provider response"),
    );

    await unassignLabelFromTask("label-task-1", "user-1");

    expect(m.githubRemove).toHaveBeenCalledWith("task-1", "bug");
    expect(m.giteaRemove).toHaveBeenCalledWith("task-1", "bug");
    expect(m.publish).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();
    expect(inspect(log.mock.calls, { depth: null })).not.toContain(
      "private provider response",
    );
  });

  it("rejects when the label is a workspace definition (taskId is null)", async () => {
    m.findFirst.mockResolvedValue(WORKSPACE_LABEL);

    await expect(
      unassignLabelFromTask("label-ws-1", "user-1"),
    ).rejects.toMatchObject({
      status: 400,
    });
    expect(m.remove).not.toHaveBeenCalled();
    expect(m.publish).not.toHaveBeenCalled();
  });
});

describe("assignLabelToTask", () => {
  it("is idempotent when the same label is already attached to the same task", async () => {
    mockAssignmentReads(TASK_LABEL);

    const result = await assignLabelToTask("label-task-1", "task-1", "user-1");

    expect(result).toEqual({ ...TASK_LABEL, taskId: "task-1" });
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.remove).not.toHaveBeenCalled();
    expect(m.publish).not.toHaveBeenCalled();
  });

  it("removes the stale task copy when moving the label to a different task", async () => {
    const stale = { ...TASK_LABEL, taskId: "task-old" };
    mockAssignmentReads(stale);
    m.select.mockReturnValueOnce(
      makeSelectMock([{ ...TASK, id: "task-old", allowed: true }]),
    );
    m.remove.mockReturnValue(makeDeleteMock(stale));
    m.insert.mockReturnValue(
      makeInsertMock({ ...TASK_LABEL, id: "label-task-2" }),
    );

    await assignLabelToTask("label-task-1", "task-1", "user-1");

    expect(m.remove).toHaveBeenCalledOnce();
    expect(m.giteaSync).toHaveBeenCalledWith("task-1", "bug", "EF4444");
    expect(m.publish).toHaveBeenCalledWith("task.labels_updated", {
      projectId: "proj-1",
      taskId: "task-old",
    });
    expect(m.githubRemove).toHaveBeenCalledWith("task-old", "bug");
    expect(m.giteaRemove).toHaveBeenCalledWith("task-old", "bug");
    expect(m.githubSync).toHaveBeenCalledWith("task-1", "bug", "EF4444");
    expect(m.publish).toHaveBeenCalledWith(
      "task.label_assigned",
      expect.objectContaining({
        taskId: "task-1",
      }),
    );
  });

  it("returns a retryable conflict when the existing assignment disappears during a concurrent attach", async () => {
    mockAssignmentReads(WORKSPACE_LABEL);
    m.select.mockReturnValueOnce(makeSelectMock([]));
    m.insert.mockReturnValue(makeInsertMock());

    await expect(
      assignLabelToTask("label-ws-1", "task-1", "user-1"),
    ).rejects.toMatchObject({
      status: 409,
    });

    expect(m.githubSync).not.toHaveBeenCalled();
    expect(m.giteaSync).not.toHaveBeenCalled();
    expect(m.publish).not.toHaveBeenCalled();
  });

  it("throws HTTP 404 when the label is removed before the transaction begins", async () => {
    mockAssignmentReads();

    await expect(
      assignLabelToTask("label-ws-1", "task-1", "user-1"),
    ).rejects.toMatchObject({
      status: 404,
    });

    expect(m.remove).not.toHaveBeenCalled();
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("rejects a target task in a project the caller cannot access", async () => {
    m.select.mockReturnValueOnce(makeSelectMock([{ ...TASK, allowed: false }]));

    await expect(
      assignLabelToTask("label-ws-1", "task-1", "user-1"),
    ).rejects.toMatchObject({ status: 403 });

    expect(m.insert).not.toHaveBeenCalled();
    expect(m.publish).not.toHaveBeenCalled();
  });
});
