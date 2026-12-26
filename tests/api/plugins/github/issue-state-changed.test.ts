import { beforeEach, expect, it, vi } from "vite-plus/test";
import { handleIssueStateChanged } from "../../../../apps/api/src/plugins/github/webhooks/issue-state-changed";

const m = vi.hoisted(() => ({
  links: vi.fn(),
  find: vi.fn(),
  update: vi.fn(),
  status: vi.fn(),
}));
vi.mock("../../../../apps/api/src/database", () => ({
  default: {
    query: {
      taskTable: {
        findFirst: async () => ({ id: "task", projectId: "project" }),
      },
      columnTable: { findFirst: async () => undefined },
    },
  },
}));
vi.mock("../../../../apps/api/src/events", () => ({ publishEvent: vi.fn() }));
vi.mock(
  "../../../../apps/api/src/plugins/github/services/task-service",
  async (original) => ({
    ...(await original<
      typeof import("../../../../apps/api/src/plugins/github/services/task-service")
    >()),
    findAllIntegrationsByRepo: m.find,
    updateTaskStatus: m.status,
  }),
);
vi.mock(
  "../../../../apps/api/src/plugins/github/services/link-manager",
  () => ({
    findExternalLink: m.links,
    updateExternalLink: m.update,
  }),
);
vi.mock(
  "../../../../apps/api/src/plugins/sync/resolve-workflow-column",
  () => ({
    resolveWorkflowColumnSlug: async () => "to-do",
  }),
);
const payload = {
  action: "reopened",
  installation: { id: 10 },
  repository: {
    id: 20,
    owner: { login: "example" },
    name: "repo",
    full_name: "example/repo",
  },
  issue: {
    number: 1,
    title: "Issue",
    html_url: "https://github.com/example/repo/issues/1",
    state: "open",
  },
};
beforeEach(() => {
  vi.resetAllMocks();
  m.find.mockResolvedValue([{ id: "integration-1" }, { id: "integration-2" }]);
  m.status.mockResolvedValue({ applied: false });
});
it("continues through all linked rows after JSON null metadata", async () => {
  m.links
    .mockResolvedValueOnce({ id: "first", taskId: "task", metadata: "null" })
    .mockResolvedValueOnce({
      id: "second",
      taskId: "task",
      metadata: '{"custom":"keep"}',
    });
  await handleIssueStateChanged(payload);
  expect(m.update).toHaveBeenCalledWith(
    "first",
    {
      metadata: expect.objectContaining({ state: "open" }),
    },
    expect.anything(),
  );
  expect(m.update).toHaveBeenCalledWith(
    "second",
    {
      metadata: expect.objectContaining({ custom: "keep", state: "open" }),
    },
    expect.anything(),
  );
  expect(m.status).toHaveBeenCalledTimes(2);
});
it.each(['{"createdFrom":"kaneo"}', '{"state":"open"}'])(
  "skips a redundant reopen for %s",
  async (metadata) => {
    m.find.mockResolvedValue([{ id: "integration-1" }]);
    m.links.mockResolvedValue({ id: "first", taskId: "task", metadata });
    await handleIssueStateChanged(payload);
    expect(m.update).not.toHaveBeenCalled();
    expect(m.status).not.toHaveBeenCalled();
  },
);

vi.mock(
  "../../../../apps/api/src/plugins/github/services/with-integration-link",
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
        (await import("../../../../apps/api/src/database")).default,
        () => {},
        link,
      ),
  }),
);
