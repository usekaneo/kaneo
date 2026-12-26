import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  removeLabelFromGitlab,
  syncLabelToGitlab,
} from "../../../../../apps/api/src/plugins/gitlab/utils/sync-label-to-gitlab";

const mocks = vi.hoisted(() => ({
  externalLinkFindMany: vi.fn(),
  createGitlabClient: vi.fn(),
  updateIssue: vi.fn(),
}));

vi.mock("../../../../../apps/api/src/database", () => ({
  default: {
    query: {
      externalLinkTable: {
        findMany: mocks.externalLinkFindMany,
      },
    },
  },
}));

vi.mock("../../../../../apps/api/src/plugins/gitlab/utils/gitlab-api", () => ({
  createGitlabClient: mocks.createGitlabClient,
}));

function issueLink(isActive: boolean | null) {
  return {
    id: "link-1",
    taskId: "task-1",
    resourceType: "issue",
    externalId: "3",
    integration: {
      id: "integration-1",
      type: "gitlab",
      isActive,
      config: JSON.stringify({
        baseUrl: "https://gitlab.com",
        accessToken: "token",
        projectPath: "acme/web",
      }),
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createGitlabClient.mockReturnValue({
    listLabels: async () => [{ id: 1, name: "bug" }],
    getIssue: async () => ({ iid: 3, labels: [] }),
    updateIssue: mocks.updateIssue,
  });
});

describe("GitLab label sync", () => {
  it("adds and removes an ordinary label on the linked GitLab issue", async () => {
    mocks.externalLinkFindMany.mockResolvedValue([issueLink(true)]);

    await syncLabelToGitlab("task-1", "bug", "#EF4444");

    await removeLabelFromGitlab("task-1", "bug");
    expect(mocks.updateIssue.mock.calls).toEqual([
      ["acme/web", 3, { add_labels: "bug" }],
      ["acme/web", 3, { remove_labels: "bug" }],
    ]);
  });

  it("leaves GitLab alone when the integration is disabled", async () => {
    mocks.externalLinkFindMany.mockResolvedValue([issueLink(false)]);

    await syncLabelToGitlab("task-1", "bug", "#EF4444");
    await removeLabelFromGitlab("task-1", "bug");

    expect(mocks.createGitlabClient).not.toHaveBeenCalled();
  });
});

it.each(["priority:urgent", "status:done", "bug, status:done"])(
  "does not add or remove task-field label %s with ordinary label permissions",
  async (name) => {
    mocks.externalLinkFindMany.mockResolvedValue([issueLink(true)]);
    await syncLabelToGitlab("task-1", name, "red");
    await removeLabelFromGitlab("task-1", name);
    expect(mocks.createGitlabClient).not.toHaveBeenCalled();
  },
);

// Policy enforcement is covered by the PostgreSQL sync-rules integration tests.
vi.mock("../../../../../apps/api/src/plugins/sync/eligibility", () => ({
  canSyncTask: async () => true,
}));

vi.mock(
  "../../../../../apps/api/src/plugins/sync/dispatch-issue-write",
  () => ({
    dispatchIssueWrite: async (
      _link: unknown,
      _config: unknown,
      send: () => Promise<unknown>,
    ) => ({ value: await send() }),
  }),
);
