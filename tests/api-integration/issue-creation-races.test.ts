import { createGiteaClient } from "../../apps/api/src/plugins/gitea/utils/gitea-api";
import { createGitlabClient } from "../../apps/api/src/plugins/gitlab/utils/gitlab-api";
import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { importIssues } from "../../apps/api/src/github-integration/controllers/import-issues";
import { handleTaskCreated } from "../../apps/api/src/plugins/github/events/task-created";
import { createExternalLink } from "../../apps/api/src/plugins/github/services/link-manager";
import { handleIssueOpened } from "../../apps/api/src/plugins/github/webhooks/issue-opened";
import { createIssueOnce } from "../../apps/api/src/plugins/sync/create-issue-once";
import {
  issueCreationKey,
  withSyncLease,
} from "../../apps/api/src/plugins/sync/lease";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  fetch: vi.fn(),
  graphql: vi.fn(),
  labels: vi.fn(),
}));
vi.mock("../../apps/api/src/import/destination-fetch", () => ({
  destinationFetch: mocks.fetch,
}));
vi.mock("../../apps/api/src/plugins/github/utils/github-app", () => ({
  getGithubApp: () => ({ getInstallationOctokit: async () => ({}) }),
  getVerifiedInstallationOctokit: async () => ({
    graphql: mocks.graphql,
    rest: { issues: { create: mocks.create } },
  }),
}));
vi.mock("../../apps/api/src/plugins/github/utils/labels", () => ({
  addLabelsToIssue: mocks.labels,
  removeLabel: async () => {},
}));

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});

const url = "https://github.com/team/repo/issues/12";
const issue = {
  number: 12,
  title: "Moved task",
  html_url: url,
  state: "open",
  user: { login: "api-user" },
};
const repository = {
  id: 1,
  owner: { login: "team" },
  name: "repo",
  full_name: "team/repo",
};
async function setup() {
  const { workspace, user } = await createWorkspaceMember();
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const config = {
    repositoryOwner: "team",
    repositoryName: "repo",
    repositoryId: 1,
    installationId: 2,
    verifiedGithubAccountId: "3",
    verifiedByUserId: user.id,
    commentTaskLinkOnGitHubIssue: false,
  };
  const [integration] = await db
    .insert(schema.integrationTable)
    .values({
      projectId: project.id,
      type: "github",
      config: JSON.stringify(config),
      isActive: true,
    })
    .returning();
  await db
    .update(schema.projectTable)
    .set({ lastTaskNumber: 1 })
    .where(eq(schema.projectTable.id, project.id));
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      number: 1,
      title: issue.title,
      columnId: columns.todo.id,
      status: columns.todo.slug,
    })
    .returning();
  const context = {
    projectId: project.id,
    integrationId: integration!.id,
    config,
  };
  const taskId = task!.id;
  const event = {
    taskId,
    projectId: project.id,
    title: issue.title,
    description: null,
    priority: null,
    status: columns.todo.slug,
    number: 1,
    userId: user.id,
  };
  const link = () =>
    createExternalLink({
      integrationId: context.integrationId,
      taskId,
      resourceType: "issue",
      externalId: "12",
      url,
      title: issue.title,
      metadata: { createdFrom: "kaneo" },
    });
  return { context, taskId, event, link };
}

function page(body: string) {
  const empty = {
    totalCount: 0,
    nodes: [],
    pageInfo: { hasNextPage: false, endCursor: null },
  };
  mocks.graphql.mockImplementation(async (query: string) => ({
    repository: {
      databaseId: 1,
      ...(query.includes("query ImportIssues(")
        ? {
            issues: {
              totalCount: 1,
              pageInfo: { hasNextPage: false, endCursor: "issue-12" },
              nodes: [
                {
                  number: 12,
                  title: issue.title,
                  body,
                  url,
                  state: "OPEN",
                  createdAt: "2020-01-01T00:00:00Z",
                  author: null,
                  labels: empty,
                  comments: empty,
                },
              ],
            },
          }
        : { pullRequests: empty }),
    },
  }));
}

it.each(["original", "removed", "copied"])(
  "preserves the import cursor with a %s footer until an exported issue is linked",
  async (footer) => {
    const { context, event, taskId } = await setup();
    const started = Promise.withResolvers<string>();
    const gate = Promise.withResolvers<void>();
    mocks.create.mockImplementationOnce(async ({ body }: { body: string }) => {
      started.resolve(body);
      await gate.promise;
      return { data: issue };
    });
    const exporting = handleTaskCreated(event, context);
    let runId: string | undefined;
    try {
      const body = await started.promise;
      page(
        footer === "original"
          ? body
          : footer === "removed"
            ? "Edited remotely"
            : "<sub>Task: unrelated</sub>",
      );
      await expect(importIssues(context.projectId)).rejects.toMatchObject({
        status: 429,
      });
      const run = await db.query.githubImportTable.findFirst();
      expect(run!.state).toMatchObject({ phase: "issues", issueCursor: null });
      runId = run!.runId;
      expect(await db.query.externalLinkTable.findMany()).toHaveLength(0);
      expect(await db.query.taskTable.findMany()).toHaveLength(1);
    } finally {
      gate.resolve();
      await exporting;
    }
    expect(await importIssues(context.projectId, runId)).toMatchObject({
      imported: 0,
      updated: 1,
    });
    expect(await db.query.taskTable.findMany()).toHaveLength(1);
    expect(await db.query.externalLinkTable.findMany()).toMatchObject([
      { taskId, externalId: "12" },
    ]);
    expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
  },
);

it("defers only the busy binding of a verified issue-open delivery", async () => {
  const { context, taskId } = await setup();
  const { workspace, user } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const [other] = await db
    .insert(schema.integrationTable)
    .values({
      projectId: project.id,
      type: "github",
      isActive: true,
      config: JSON.stringify({ ...context.config, verifiedByUserId: user.id }),
    })
    .returning();
  await withSyncLease(
    issueCreationKey(context.integrationId, taskId),
    async () => {
      await handleIssueOpened({
        action: "opened",
        installation: { id: 2 },
        repository,
        issue: { ...issue, body: `<sub>Task: ${taskId}</sub>` },
      });
      const jobs = await db.query.jobLeaseTable.findMany();
      expect(jobs.filter((j) => j.name.startsWith("sync-open:"))).toMatchObject(
        [{ name: `sync-open:${context.integrationId}:12` }],
      );
      const links = await db.query.externalLinkTable.findMany();
      expect(links).toMatchObject([
        { integrationId: other!.id, externalId: "12" },
      ]);
      expect(links[0]!.taskId).not.toBe(taskId);
      expect(
        await db.query.taskTable.findFirst({
          where: eq(schema.taskTable.id, links[0]!.taskId),
        }),
      ).toMatchObject({ projectId: project.id, userId: null });
    },
  );
});

it("recovers a confirmed issue after a crash without sending another POST", async () => {
  const { context, taskId, link } = await setup();
  const send = vi.fn(async () => issue);
  const read = vi.fn(async () => issue);
  const create = () =>
    createIssueOnce(context, taskId, send, (result) => result.number, read);
  await create();
  page("The issue footer was removed before the link committed");
  await expect(importIssues(context.projectId)).rejects.toMatchObject({
    status: 429,
  });
  await create();
  expect(send).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledWith(12);
  await link();
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
  expect(await db.query.externalLinkTable.findMany()).toMatchObject([
    { taskId, externalId: "12" },
  ]);
});

it("refuses a stale receipt after the integration changes repositories", async () => {
  const { context, taskId, link } = await setup();
  const send = vi.fn(async () => issue);
  const read = vi.fn(async () => issue);
  await createIssueOnce(context, taskId, send, (result) => result.number, read);
  const next = {
    ...context,
    config: { ...context.config, repositoryId: 5, repositoryName: "new" },
  };
  await db
    .update(schema.integrationTable)
    .set({ config: JSON.stringify(next.config) })
    .where(eq(schema.integrationTable.id, context.integrationId));
  await expect(link()).rejects.toThrow("no longer matches");
  await expect(
    createIssueOnce(context, taskId, send, (result) => result.number, read),
  ).rejects.toThrow("target changed");
  expect(send).toHaveBeenCalledOnce();
  expect(await db.query.externalLinkTable.findMany()).toHaveLength(0);
  const nextIssue = await createIssueOnce(
    next,
    taskId,
    async () => 17,
    (result) => result,
    vi.fn(),
  );
  expect(nextIssue).toBe(17);
  expect(read).not.toHaveBeenCalled();
});

it("rolls back the receipt claim if another task already owns the issue", async () => {
  const { context, taskId, link } = await setup();
  await createIssueOnce(
    context,
    taskId,
    async () => 12,
    (result) => result,
    vi.fn(),
  );
  const [existing] = await db
    .insert(schema.taskTable)
    .values({
      projectId: context.projectId,
      title: "Other task",
      number: 2,
    })
    .returning();
  await db.insert(schema.externalLinkTable).values({
    taskId: existing!.id,
    integrationId: context.integrationId,
    resourceType: "issue",
    externalId: "12",
    url,
  });
  await expect(link()).rejects.toThrow("already linked");
  expect(await db.query.jobLeaseTable.findMany()).toMatchObject([
    { owner: "12" },
  ]);
  expect(await db.query.externalLinkTable.findMany()).toMatchObject([
    { taskId: existing!.id },
  ]);
});

it.each([
  { status: 401 },
  { cause: { code: "ECONNREFUSED" } },
  { code: "ENOTFOUND" },
])("does not strand setup or connection failures %o", async (error) => {
  const { context, taskId } = await setup();
  await expect(
    createIssueOnce(
      context,
      taskId,
      async () => {
        throw error;
      },
      () => 12,
      vi.fn(),
    ),
  ).rejects.toBe(error);
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
  await expect(
    createIssueOnce(
      context,
      taskId,
      async () => 12,
      (result) => result,
      vi.fn(),
    ),
  ).resolves.toBe(12);
});

it.each(["gitea", "gitlab"] as const)(
  "releases a blocked %s destination and honors an actual HTTP retry header",
  async (type) => {
    const { context, taskId } = await setup();
    const config = {
      baseUrl: "https://127.0.0.1",
      accessToken: "fake-token",
      projectPath: "team/repo",
      repositoryOwner: "team",
      repositoryName: "repo",
    };
    await db
      .update(schema.integrationTable)
      .set({ type, config: JSON.stringify(config) })
      .where(eq(schema.integrationTable.id, context.integrationId));
    const send = async () => {
      if (type === "gitea")
        return (
          await createGiteaClient(config).createIssue("team", "repo", {
            title: "Export",
          })
        ).number;
      return (
        await createGitlabClient(config).createIssue("team/repo", {
          title: "Export",
        })
      ).iid;
    };
    const create = () =>
      createIssueOnce(
        { ...context, config },
        taskId,
        send,
        (result) => result,
        vi.fn(),
      );
    try {
      vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "false");
      await expect(create()).rejects.toThrow("non-routable");
      expect(mocks.fetch).not.toHaveBeenCalled();
      expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
      vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
      mocks.fetch.mockResolvedValueOnce(
        new Response("rate limited", {
          status: 429,
          headers: { "retry-after": "60" },
        }),
      );
      await expect(create()).rejects.toMatchObject({ status: 429 });
      await expect(create()).rejects.toThrow("rate limited");
      expect(mocks.fetch).toHaveBeenCalledTimes(1);
      expect(await db.query.jobLeaseTable.findMany()).toMatchObject([
        { owner: "retry" },
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  },
);
