import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  findAllIntegrationsByGitlabProject: vi.fn(),
  milestoneFindFirst: vi.fn(),
  createMilestone: vi.fn(),
  updateMilestone: vi.fn(),
  deleteMilestone: vi.fn(),
  findLinkedMilestone: vi.fn(),
  linkMilestone: vi.fn(),
}));

vi.mock("../../../../../apps/api/src/milestone/external-links", () => ({
  findLinkedMilestone: (...args: unknown[]) =>
    mocks.findLinkedMilestone(...args),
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

vi.mock(
  "../../../../../apps/api/src/plugins/gitlab/services/integration-lookup",
  () => ({
    findAllIntegrationsByGitlabProject: (...args: unknown[]) =>
      mocks.findAllIntegrationsByGitlabProject(...args),
  }),
);

vi.mock(
  "../../../../../apps/api/src/milestone/controllers/create-milestone",
  () => ({ default: mocks.createMilestone }),
);
vi.mock(
  "../../../../../apps/api/src/milestone/controllers/update-milestone",
  () => ({ default: mocks.updateMilestone }),
);
vi.mock(
  "../../../../../apps/api/src/milestone/controllers/delete-milestone",
  () => ({ default: mocks.deleteMilestone }),
);

const { handleGitlabMilestone } =
  await import("../../../../../apps/api/src/plugins/gitlab/webhooks/milestone");

const project = {
  name: "web",
  web_url: "https://gitlab.com/acme/web",
  path_with_namespace: "acme/web",
};

function payload(
  action: string,
  attributes: Record<string, unknown> = {},
  changes?: Record<string, unknown>,
) {
  // GitLab puts the action at the top level of a milestone event.
  return {
    action,
    object_attributes: {
      id: 7,
      title: "tap-tempo 1.0.1",
      description: "",
      state: "active",
      due_date: "2026-12-15",
      project_id: 3,
      ...attributes,
    },
    ...(changes ? { changes } : {}),
    project,
  };
}

const existing = {
  id: "milestone-1",
  projectId: "project-1",
  title: "tap-tempo 1.0.1",
  description: null,
  dueDate: new Date("2026-12-15T00:00:00Z"),
  state: "active",
};

const source = { sourceIntegrationId: "integration-1" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findAllIntegrationsByGitlabProject.mockResolvedValue([
    { id: "integration-1", projectId: "project-1" },
  ]);
  mocks.milestoneFindFirst.mockResolvedValue(undefined);
  mocks.findLinkedMilestone.mockResolvedValue(undefined);
  mocks.createMilestone.mockResolvedValue({ id: "milestone-new" });
});

describe("handleGitlabMilestone", () => {
  it("creates a milestone that only GitLab has", async () => {
    await handleGitlabMilestone(payload("create"), "integration-1");

    expect(mocks.createMilestone).toHaveBeenCalledWith(
      "project-1",
      {
        title: "tap-tempo 1.0.1",
        description: null,
        dueDate: "2026-12-15",
        state: "active",
      },
      source,
    );
  });

  it("links the milestone it creates to the GitLab milestone", async () => {
    await handleGitlabMilestone(payload("create"), "integration-1");

    expect(mocks.linkMilestone).toHaveBeenCalledWith(
      expect.anything(),
      "milestone-new",
      "integration-1",
      "7",
    );
  });

  it("applies a GitLab rename with the next event, as GitLab sends none for it", async () => {
    mocks.findLinkedMilestone.mockResolvedValue({
      ...existing,
      title: "tap-tempo 1.0",
    });

    await handleGitlabMilestone(
      payload("close", { state: "closed" }),
      "integration-1",
    );

    expect(mocks.createMilestone).not.toHaveBeenCalled();
    expect(mocks.updateMilestone).toHaveBeenCalledWith(
      "milestone-1",
      { title: "tap-tempo 1.0.1", state: "closed" },
      source,
    );
  });

  it("ignores the echo of a milestone Kaneo created", async () => {
    mocks.milestoneFindFirst.mockResolvedValue(existing);

    await handleGitlabMilestone(payload("create"), "integration-1");

    expect(mocks.createMilestone).not.toHaveBeenCalled();
    expect(mocks.updateMilestone).not.toHaveBeenCalled();
  });

  it("closes the Kaneo milestone when GitLab closes it", async () => {
    mocks.milestoneFindFirst.mockResolvedValue(existing);

    await handleGitlabMilestone(
      payload("close", { state: "closed" }),
      "integration-1",
    );

    expect(mocks.updateMilestone).toHaveBeenCalledWith(
      "milestone-1",
      { state: "closed" },
      source,
    );
  });

  it("renames the milestone found under the previous title", async () => {
    mocks.milestoneFindFirst.mockResolvedValueOnce({
      ...existing,
      title: "tap-tempo 1.0",
    });

    await handleGitlabMilestone(
      payload(
        "update",
        {},
        {
          title: { previous: "tap-tempo 1.0", current: "tap-tempo 1.0.1" },
        },
      ),
      "integration-1",
    );

    expect(mocks.updateMilestone).toHaveBeenCalledWith(
      "milestone-1",
      { title: "tap-tempo 1.0.1" },
      source,
    );
  });

  it("deletes the Kaneo milestone when GitLab deletes it", async () => {
    mocks.milestoneFindFirst.mockResolvedValue(existing);

    await handleGitlabMilestone(payload("delete"), "integration-1");

    expect(mocks.deleteMilestone).toHaveBeenCalledWith("milestone-1", source);
  });

  it("does not create a milestone for the delete of one Kaneo never had", async () => {
    await handleGitlabMilestone(payload("delete"), "integration-1");

    expect(mocks.deleteMilestone).not.toHaveBeenCalled();
    expect(mocks.createMilestone).not.toHaveBeenCalled();
  });

  it("ignores group milestones", async () => {
    await handleGitlabMilestone(
      payload("create", { group_id: 4, project_id: null }),
      "integration-1",
    );

    expect(mocks.findAllIntegrationsByGitlabProject).not.toHaveBeenCalled();
    expect(mocks.createMilestone).not.toHaveBeenCalled();
  });

  it("acknowledges a GitLab title that another Kaneo milestone already uses", async () => {
    mocks.createMilestone.mockRejectedValue(
      new HTTPException(409, { message: "duplicate" }),
    );

    await expect(
      handleGitlabMilestone(payload("create"), "integration-1"),
    ).resolves.toBeUndefined();
  });
});
