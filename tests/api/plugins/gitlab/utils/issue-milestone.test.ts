import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  selected: [] as Array<Array<Record<string, unknown>>>,
  inserted: [] as Array<Record<string, unknown>>,
  insertReturns: [] as Array<Record<string, unknown>>,
  taskUpdates: [] as Array<Record<string, unknown>>,
  publishMilestoneChanged: vi.fn(),
  publishTaskMilestoneChanged: vi.fn(),
  getMilestone: vi.fn(),
}));

vi.mock("../../../../../apps/api/src/milestone/milestone-events", () => ({
  publishMilestoneChanged: (...args: unknown[]) =>
    mocks.publishMilestoneChanged(...args),
}));

vi.mock(
  "../../../../../apps/api/src/task/publish-task-milestone-changed",
  () => ({
    publishTaskMilestoneChanged: (...args: unknown[]) =>
      mocks.publishTaskMilestoneChanged(...args),
  }),
);

vi.mock("../../../../../apps/api/src/plugins/gitlab/utils/gitlab-api", () => ({
  createGitlabClient: () => ({ getMilestone: mocks.getMilestone }),
}));

const { applyIssueMilestone, fetchIssueMilestone } =
  await import("../../../../../apps/api/src/plugins/gitlab/utils/issue-milestone");

const database = {
  select: () => ({
    from: () => ({ where: async () => mocks.selected.shift() ?? [] }),
  }),
  insert: () => ({
    values: (values: Record<string, unknown>) => {
      mocks.inserted.push(values);
      return {
        onConflictDoNothing: () => ({
          returning: async () => mocks.insertReturns,
        }),
      };
    },
  }),
  update: () => ({
    set: (values: Record<string, unknown>) => {
      mocks.taskUpdates.push(values);
      return { where: async () => undefined };
    },
  }),
} as unknown as Parameters<typeof applyIssueMilestone>[0];

const gitlabMilestone = {
  id: 7,
  title: "tap-tempo 1.0.1",
  description: "Store release",
  state: "active" as const,
  due_date: "2026-12-15",
};

const integration = { id: "integration-1", project: { workspaceId: "ws-1" } };

async function apply(
  task: { milestoneId: string | null },
  gitlab: typeof gitlabMilestone | null,
) {
  const effects: Array<() => Promise<void>> = [];
  await applyIssueMilestone(
    database,
    (effect) => effects.push(effect),
    { id: "task-1", projectId: "project-1", title: "Ship it", ...task },
    gitlab,
    integration,
  );
  for (const effect of effects) await effect();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.selected.length = 0;
  mocks.inserted.length = 0;
  mocks.insertReturns = [];
  mocks.taskUpdates.length = 0;
});

describe("applyIssueMilestone", () => {
  it("puts the task in the Kaneo milestone with the GitLab milestone's title", async () => {
    mocks.selected.push([{ id: "milestone-1", title: "tap-tempo 1.0.1" }]);

    await apply({ milestoneId: null }, gitlabMilestone);

    expect(mocks.inserted).toHaveLength(0);
    expect(mocks.taskUpdates).toEqual([{ milestoneId: "milestone-1" }]);
    expect(mocks.publishTaskMilestoneChanged).toHaveBeenCalledWith(
      expect.objectContaining({ milestoneId: null }),
      expect.objectContaining({ milestoneId: "milestone-1" }),
      expect.objectContaining({ sourceIntegrationId: "integration-1" }),
    );
  });

  it("creates the milestone in Kaneo when only GitLab has it", async () => {
    mocks.insertReturns = [{ id: "milestone-2", title: "tap-tempo 1.0.1" }];

    await apply({ milestoneId: null }, gitlabMilestone);

    expect(mocks.inserted).toEqual([
      {
        projectId: "project-1",
        title: "tap-tempo 1.0.1",
        description: "Store release",
        dueDate: new Date("2026-12-15"),
        state: "active",
      },
    ]);
    expect(mocks.publishMilestoneChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "created",
        sourceIntegrationId: "integration-1",
      }),
    );
    expect(mocks.taskUpdates).toEqual([{ milestoneId: "milestone-2" }]);
  });

  it("changes nothing for the echo of Kaneo's own assignment", async () => {
    mocks.selected.push([{ id: "milestone-1", title: "tap-tempo 1.0.1" }]);

    await apply({ milestoneId: "milestone-1" }, gitlabMilestone);

    expect(mocks.taskUpdates).toHaveLength(0);
    expect(mocks.publishTaskMilestoneChanged).not.toHaveBeenCalled();
  });

  it("removes the task's milestone when the issue lost its milestone", async () => {
    await apply({ milestoneId: "milestone-1" }, null);

    expect(mocks.taskUpdates).toEqual([{ milestoneId: null }]);
  });
});

describe("fetchIssueMilestone", () => {
  const config = {
    baseUrl: "https://gitlab.com",
    accessToken: "token",
    projectPath: "acme/web",
  };

  it("reports no milestone without calling GitLab", async () => {
    await expect(fetchIssueMilestone(config, null)).resolves.toBeNull();
    expect(mocks.getMilestone).not.toHaveBeenCalled();
  });

  it("leaves the milestone unknown when GitLab cannot read it", async () => {
    mocks.getMilestone.mockRejectedValue(new Error("404 Not Found"));

    await expect(fetchIssueMilestone(config, 99)).resolves.toBeUndefined();
  });
});
