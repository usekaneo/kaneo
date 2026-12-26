import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { handleGitlabIssueUpdated } from "../../../../../apps/api/src/plugins/gitlab/webhooks/issue-updated";

const mocks = vi.hoisted(() => ({
  findExternalLink: vi.fn(),
  updateExternalLink: vi.fn(),
  set: vi.fn(() => ({ where: async () => undefined })),
}));
vi.mock("../../../../../apps/api/src/database", () => ({
  default: {
    update: () => ({ set: mocks.set }),
    query: {
      taskTable: {
        findFirst: async () => ({ id: "task-1", projectId: "project-1" }),
      },
    },
  },
}));
vi.mock("../../../../../apps/api/src/events", () => ({
  publishEvent: vi.fn(),
}));

vi.mock(
  "../../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    findExternalLink: mocks.findExternalLink,
    updateExternalLink: mocks.updateExternalLink,
  }),
);

vi.mock(
  "../../../../../apps/api/src/plugins/github/services/task-service",
  () => ({
    updateTaskStatus: vi.fn(),
  }),
);

vi.mock(
  "../../../../../apps/api/src/plugins/gitlab/services/integration-lookup",
  () => ({
    findAllIntegrationsByGitlabProject: async () => [
      { id: "integration-1", projectId: "project-1" },
    ],
  }),
);

function titleChangedPayload(title: string) {
  return {
    object_attributes: {
      iid: 42,
      title,
      description: "Steps to reproduce",
      url: "https://gitlab.com/usekaneo/kaneo/-/issues/42",
      action: "update",
    },
    changes: {
      title: { previous: "Old title", current: title },
    },
    project: {
      name: "kaneo",
      web_url: "https://gitlab.com/usekaneo/kaneo",
      path_with_namespace: "usekaneo/kaneo",
    },
  };
}

function linkWithLastTitleWrittenByKaneo(title: string) {
  return {
    id: "link-1",
    taskId: "task-1",
    metadata: JSON.stringify({
      state: "open",
      lastSync: {
        title: {
          // Just now, so a window-based guard would swallow both cases below.
          timestamp: new Date().toISOString(),
          source: "kaneo",
          value: title,
        },
      },
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("handleGitlabIssueUpdated", () => {
  it("applies an unstamped edit without copying the Kaneo footer", async () => {
    mocks.findExternalLink.mockResolvedValue({
      id: "link-1",
      taskId: "task-1",
      metadata: null,
    });
    const payload = titleChangedPayload("Fix the login bug");
    const description = "Edited body\n\n---\n<sub>Task: task-1</sub>";
    await handleGitlabIssueUpdated({
      ...payload,
      object_attributes: { ...payload.object_attributes, description },
      changes: {
        ...payload.changes,
        description: { previous: "Old body", current: description },
      },
    });
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith({
      title: "Fix the login bug",
      description: "Edited body",
    });
  });

  it("ignores the echo of a title Kaneo just wrote", async () => {
    mocks.findExternalLink.mockResolvedValue(
      linkWithLastTitleWrittenByKaneo("Written by Kaneo"),
    );

    await handleGitlabIssueUpdated(titleChangedPayload("Written by Kaneo"));

    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.updateExternalLink).not.toHaveBeenCalled();
  });

  it("keeps a different title edited right after Kaneo's own write", async () => {
    mocks.findExternalLink.mockResolvedValue(
      linkWithLastTitleWrittenByKaneo("Written by Kaneo"),
    );

    await handleGitlabIssueUpdated(titleChangedPayload("Edited in GitLab"));

    expect(mocks.set).toHaveBeenCalledExactlyOnceWith({
      title: "Edited in GitLab",
    });
  });
});

vi.mock(
  "../../../../../apps/api/src/plugins/github/services/with-integration-link",
  () => ({
    withIntegrationLink: async (
      link: unknown,
      _integration: unknown,
      apply: (
        database: unknown,
        afterCommit: unknown,
        link: unknown,
      ) => Promise<unknown>,
    ) =>
      apply(
        (await import("../../../../../apps/api/src/database")).default,
        () => {},
        link,
      ),
  }),
);
