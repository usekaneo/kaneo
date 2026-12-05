import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  issueLink: vi.fn(),
  canSyncTask: vi.fn(),
  milestoneFindFirst: vi.fn(),
  findMilestoneByTitle: vi.fn(),
  createMilestone: vi.fn(),
  updateMilestone: vi.fn(),
  updateIssue: vi.fn(),
  linkedExternalId: vi.fn(),
  linkMilestone: vi.fn(),
  getMilestone: vi.fn(),
}));

vi.mock("../../../../../apps/api/src/milestone/external-links", () => ({
  linkedExternalId: (...args: unknown[]) => mocks.linkedExternalId(...args),
  linkMilestone: (...args: unknown[]) => mocks.linkMilestone(...args),
}));

vi.mock("../../../../../apps/api/src/database", () => ({
  default: {
    query: {
      milestoneTable: {
        findFirst: (...args: unknown[]) => mocks.milestoneFindFirst(...args),
      },
    },
  },
}));

vi.mock("../../../../../apps/api/src/plugins/sync/eligibility", () => ({
  canSyncTask: (...args: unknown[]) => mocks.canSyncTask(...args),
}));

vi.mock(
  "../../../../../apps/api/src/plugins/sync/dispatch-issue-write",
  () => ({
    createIssueWrite: () => (send: () => Promise<unknown>) => send(),
  }),
);

vi.mock(
  "../../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    findExternalLinksByTask: async () => {
      const link = mocks.issueLink();
      return link ? [link] : [];
    },
  }),
);

vi.mock("../../../../../apps/api/src/plugins/gitlab/utils/gitlab-api", () => ({
  GitlabApiError: class extends Error {},
  createGitlabClient: () => ({
    getMilestone: mocks.getMilestone,
    findMilestoneByTitle: mocks.findMilestoneByTitle,
    createMilestone: mocks.createMilestone,
    updateMilestone: mocks.updateMilestone,
    updateIssue: mocks.updateIssue,
  }),
}));

const { handleTaskMilestoneChanged } =
  await import("../../../../../apps/api/src/plugins/gitlab/events/task-milestone-changed");

const context = {
  integrationId: "integration-1",
  projectId: "project-1",
  config: {
    baseUrl: "https://gitlab.com",
    accessToken: "token",
    projectPath: "acme/web",
  },
};

const milestone = {
  id: "milestone-1",
  title: "tap-tempo 1.0.1",
  description: null,
  dueDate: null,
  state: "active",
};

function change(newMilestoneId: string | null) {
  return handleTaskMilestoneChanged(
    {
      taskId: "task-1",
      projectId: "project-1",
      userId: "user-1",
      oldMilestoneId: null,
      newMilestoneId,
    },
    context,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.canSyncTask.mockResolvedValue(true);
  mocks.issueLink.mockReturnValue({
    id: "link-1",
    integrationId: "integration-1",
    resourceType: "issue",
    externalId: "12",
  });
  mocks.milestoneFindFirst.mockResolvedValue(milestone);
  mocks.linkedExternalId.mockResolvedValue(undefined);
});

describe("handleTaskMilestoneChanged", () => {
  it("sets the issue's milestone to the GitLab milestone with the same title", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue({ ...milestone, id: 7 });

    await change("milestone-1");

    expect(mocks.createMilestone).not.toHaveBeenCalled();
    expect(mocks.updateIssue).toHaveBeenCalledWith("acme/web", 12, {
      milestone_id: 7,
    });
  });

  it("creates the GitLab milestone first when only Kaneo has it", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue(undefined);
    mocks.createMilestone.mockResolvedValue({ ...milestone, id: 9 });

    await change("milestone-1");

    expect(mocks.createMilestone).toHaveBeenCalledWith("acme/web", {
      title: "tap-tempo 1.0.1",
      description: null,
      due_date: null,
    });
    expect(mocks.updateIssue).toHaveBeenCalledWith("acme/web", 12, {
      milestone_id: 9,
    });
  });

  it("uses the linked GitLab milestone after it was renamed in GitLab", async () => {
    mocks.linkedExternalId.mockResolvedValue("7");
    mocks.getMilestone.mockResolvedValue({
      ...milestone,
      id: 7,
      title: "renamed in GitLab",
    });

    await change("milestone-1");

    expect(mocks.findMilestoneByTitle).not.toHaveBeenCalled();
    expect(mocks.createMilestone).not.toHaveBeenCalled();
    expect(mocks.updateIssue).toHaveBeenCalledWith("acme/web", 12, {
      milestone_id: 7,
    });
  });

  it("removes the issue's milestone when the task leaves its milestone", async () => {
    await change(null);

    expect(mocks.findMilestoneByTitle).not.toHaveBeenCalled();
    expect(mocks.updateIssue).toHaveBeenCalledWith("acme/web", 12, {
      milestone_id: 0,
    });
  });

  it("skips a task without a linked issue", async () => {
    mocks.issueLink.mockReturnValue(undefined);

    await change("milestone-1");

    expect(mocks.updateIssue).not.toHaveBeenCalled();
  });

  it("skips a task that the sync rules exclude", async () => {
    mocks.canSyncTask.mockResolvedValue(false);

    await change("milestone-1");

    expect(mocks.updateIssue).not.toHaveBeenCalled();
  });
});
