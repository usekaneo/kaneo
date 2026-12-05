import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  linkedExternalId: vi.fn(),
  linkMilestone: vi.fn(),
  getMilestone: vi.fn(),
  findMilestoneByTitle: vi.fn(),
  createMilestone: vi.fn(),
  updateMilestone: vi.fn(),
  deleteMilestone: vi.fn(),
}));

vi.mock("../../../../../apps/api/src/database", () => ({ default: {} }));

vi.mock("../../../../../apps/api/src/milestone/external-links", () => ({
  linkedExternalId: (...args: unknown[]) => mocks.linkedExternalId(...args),
  linkMilestone: (...args: unknown[]) => mocks.linkMilestone(...args),
}));

vi.mock("../../../../../apps/api/src/plugins/gitlab/utils/gitlab-api", () => ({
  GitlabApiError: class extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message);
    }
  },
  createGitlabClient: () => mocks,
}));

const { handleMilestoneChanged } =
  await import("../../../../../apps/api/src/plugins/gitlab/events/milestone-changed");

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
  dueDate: new Date("2026-12-15T00:00:00Z"),
  state: "active" as const,
};

const gitlabMilestone = {
  id: 7,
  title: "tap-tempo 1.0.1",
  description: "",
  state: "active",
  due_date: "2026-12-15",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.linkedExternalId.mockResolvedValue(undefined);
  mocks.createMilestone.mockResolvedValue({ ...gitlabMilestone, id: 8 });
});

describe("handleMilestoneChanged", () => {
  it("creates the milestone in GitLab when no milestone has its title", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue(undefined);

    await handleMilestoneChanged(
      { projectId: "project-1", action: "created", milestone },
      context,
    );

    expect(mocks.createMilestone).toHaveBeenCalledWith("acme/web", {
      title: "tap-tempo 1.0.1",
      description: null,
      due_date: "2026-12-15",
    });
    expect(mocks.updateMilestone).not.toHaveBeenCalled();
  });

  it("links the GitLab milestone it creates", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue(undefined);

    await handleMilestoneChanged(
      { projectId: "project-1", action: "created", milestone },
      context,
    );

    expect(mocks.linkMilestone).toHaveBeenCalledWith(
      {},
      "milestone-1",
      "integration-1",
      "8",
    );
  });

  it("renames the linked GitLab milestone even when no title matches", async () => {
    mocks.linkedExternalId.mockResolvedValue("7");
    mocks.getMilestone.mockResolvedValue({
      ...gitlabMilestone,
      title: "renamed in GitLab",
    });
    mocks.findMilestoneByTitle.mockResolvedValue(undefined);

    await handleMilestoneChanged(
      { projectId: "project-1", action: "updated", milestone },
      context,
    );

    expect(mocks.getMilestone).toHaveBeenCalledWith("acme/web", 7);
    expect(mocks.updateMilestone).toHaveBeenCalledWith("acme/web", 7, {
      title: "tap-tempo 1.0.1",
    });
    expect(mocks.createMilestone).not.toHaveBeenCalled();
  });

  it("deletes the GitLab milestone the deleted one was linked to", async () => {
    mocks.getMilestone.mockResolvedValue({ ...gitlabMilestone, title: "x" });

    await handleMilestoneChanged(
      {
        projectId: "project-1",
        action: "deleted",
        milestone,
        externalIds: { "integration-1": "7" },
      },
      context,
    );

    expect(mocks.findMilestoneByTitle).not.toHaveBeenCalled();
    expect(mocks.deleteMilestone).toHaveBeenCalledWith("acme/web", 7);
  });

  it("closes a milestone created closed right after creating it", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue(undefined);

    await handleMilestoneChanged(
      {
        projectId: "project-1",
        action: "created",
        milestone: { ...milestone, state: "closed" },
      },
      context,
    );

    expect(mocks.updateMilestone).toHaveBeenCalledWith("acme/web", 8, {
      state_event: "close",
    });
  });

  it("renames the GitLab milestone found under the previous title", async () => {
    mocks.findMilestoneByTitle.mockImplementation(
      async (_path: string, title: string) =>
        title === "tap-tempo 1.0" ? { ...gitlabMilestone, title } : undefined,
    );

    await handleMilestoneChanged(
      {
        projectId: "project-1",
        action: "updated",
        milestone,
        previousTitle: "tap-tempo 1.0",
      },
      context,
    );

    expect(mocks.updateMilestone).toHaveBeenCalledWith("acme/web", 7, {
      title: "tap-tempo 1.0.1",
    });
    expect(mocks.createMilestone).not.toHaveBeenCalled();
  });

  it("closes and reopens the GitLab milestone with Kaneo's state", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue(gitlabMilestone);

    await handleMilestoneChanged(
      {
        projectId: "project-1",
        action: "updated",
        milestone: { ...milestone, state: "closed" },
      },
      context,
    );
    mocks.findMilestoneByTitle.mockResolvedValue({
      ...gitlabMilestone,
      state: "closed",
    });
    await handleMilestoneChanged(
      { projectId: "project-1", action: "updated", milestone },
      context,
    );

    expect(mocks.updateMilestone.mock.calls).toEqual([
      ["acme/web", 7, { state_event: "close" }],
      ["acme/web", 7, { state_event: "activate" }],
    ]);
  });

  it("writes nothing when GitLab already matches, as with a webhook echo", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue(gitlabMilestone);

    await handleMilestoneChanged(
      { projectId: "project-1", action: "updated", milestone },
      context,
    );

    expect(mocks.updateMilestone).not.toHaveBeenCalled();
    expect(mocks.createMilestone).not.toHaveBeenCalled();
  });

  it("deletes the GitLab milestone with the same title", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue(gitlabMilestone);

    await handleMilestoneChanged(
      { projectId: "project-1", action: "deleted", milestone },
      context,
    );

    expect(mocks.deleteMilestone).toHaveBeenCalledWith("acme/web", 7);
  });

  it("does not recreate a milestone deleted in Kaneo that GitLab no longer has", async () => {
    mocks.findMilestoneByTitle.mockResolvedValue(undefined);

    await handleMilestoneChanged(
      { projectId: "project-1", action: "deleted", milestone },
      context,
    );

    expect(mocks.deleteMilestone).not.toHaveBeenCalled();
    expect(mocks.createMilestone).not.toHaveBeenCalled();
  });
});
