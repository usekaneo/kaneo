import { createGiteaClient } from "../../apps/api/src/plugins/gitea/utils/gitea-api";
import { createGitlabClient } from "../../apps/api/src/plugins/gitlab/utils/gitlab-api";
import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { importIssues } from "../../apps/api/src/github-integration/controllers/import-issues";
import { handleTaskCreated } from "../../apps/api/src/plugins/github/events/task-created";
import { createExternalLink } from "../../apps/api/src/plugins/github/services/link-manager";
import { handleIssueOpened } from "../../apps/api/src/plugins/github/webhooks/issue-opened";
import {
  createIssueOnce,
  issueCreationText,
} from "../../apps/api/src/plugins/sync/create-issue-once";
import {
  cleanupIssueTextReceipts,
  issueTextReceipt,
} from "../../apps/api/src/plugins/sync/issue-text-receipt";
import { replayDeferredIssueOpens } from "../../apps/api/src/plugins/sync/replay-deferred-issue-opens";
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
  getIssue: vi.fn(),
  getRepository: vi.fn(),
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
    rest: {
      issues: { create: mocks.create, get: mocks.getIssue },
      repos: { get: mocks.getRepository },
    },
  }),
}));
vi.mock("../../apps/api/src/plugins/github/utils/labels", () => ({
  addLabelsToIssue: mocks.labels,
  removeLabel: async () => {},
}));

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
  mocks.getIssue.mockReset();
  mocks.getRepository.mockReset();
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
    mocks.getIssue.mockResolvedValueOnce({ data: issue });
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

function issueAt(number: number) {
  return {
    ...issue,
    number,
    html_url: `https://github.com/team/repo/issues/${number}`,
  };
}

async function queueIssueOpens(...numbers: number[]) {
  const { context, taskId } = await setup();
  await withSyncLease(
    issueCreationKey(context.integrationId, taskId),
    async () => {
      for (const number of numbers) {
        await handleIssueOpened({
          action: "opened",
          installation: { id: 2 },
          repository,
          issue: { ...issueAt(number), body: `<sub>Task: ${taskId}</sub>` },
        });
      }
    },
  );
  return (number: number) => `sync-open:${context.integrationId}:${number}`;
}

it("replays valid deferred opens alongside deletion, private access and transient failures", async () => {
  const key = await queueIssueOpens(10, 11, 12, 13, 14);
  mocks.getIssue.mockImplementation(async ({ issue_number: number }) => {
    if (number === 12) return { data: issue };
    if (number === 14)
      throw Object.assign(new Error("provider retry requested"), {
        status: 410,
        response: { headers: { "retry-after": "120" } },
      });
    const status = number === 10 ? 410 : number === 11 ? 404 : 503;
    throw Object.assign(new Error("provider failure"), { status });
  });
  mocks.getRepository.mockResolvedValueOnce({
    data: { id: 1, has_issues: true },
  });
  expect(await replayDeferredIssueOpens()).toEqual({ degraded: true });
  const jobs = await db.query.jobLeaseTable.findMany();
  expect(jobs.map((job) => job.name).sort()).toEqual([
    key(11),
    key(13),
    key(14),
  ]);
  expect(mocks.getRepository).toHaveBeenCalledExactlyOnceWith({
    owner: "team",
    repo: "repo",
    request: { timeout: 10_000 },
  });
  expect(await db.query.externalLinkTable.findMany()).toMatchObject([
    { externalId: "12" },
  ]);

  mocks.getIssue.mockImplementation(async ({ issue_number: number }) => ({
    data: issueAt(number),
  }));
  await db.update(schema.jobLeaseTable).set({ expiresAt: new Date(0) });
  expect(await replayDeferredIssueOpens()).toEqual({ degraded: false });
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
  const links = await db.query.externalLinkTable.findMany();
  expect(links.map((link) => link.externalId).sort()).toEqual([
    "11",
    "12",
    "13",
    "14",
  ]);
});

it.each([{ id: 1, has_issues: false }, { id: 1 }, { id: 2, has_issues: true }])(
  "retains a deferred open on 410 when the repository is unavailable or changed (%o)",
  async (data) => {
    const key = await queueIssueOpens(12);
    mocks.getIssue.mockRejectedValueOnce({ status: 410 });
    mocks.getRepository.mockResolvedValueOnce({ data });
    expect(await replayDeferredIssueOpens()).toEqual({ degraded: true });
    expect(await db.query.jobLeaseTable.findMany()).toMatchObject([
      { name: key(12) },
    ]);
  },
);

it("retires deleted deferred opens without degrading the run or removing a new delivery", async () => {
  const key = await queueIssueOpens(12, 13);
  const replaced = await db.query.jobLeaseTable.findFirst({
    where: eq(schema.jobLeaseTable.name, key(13)),
  });
  const owner = JSON.stringify({
    ...JSON.parse(replaced!.owner),
    id: "redelivery",
  });
  mocks.getIssue.mockImplementation(async ({ issue_number: number }) => {
    if (number === 13) {
      await db
        .update(schema.jobLeaseTable)
        .set({ owner })
        .where(eq(schema.jobLeaseTable.name, key(13)));
    }
    throw Object.assign(new Error("Gone"), { status: 410 });
  });
  mocks.getRepository.mockResolvedValue({ data: { id: 1, has_issues: true } });
  expect(await replayDeferredIssueOpens()).toEqual({ degraded: false });
  expect(await db.query.jobLeaseTable.findMany()).toMatchObject([
    { name: key(13), owner },
  ]);
  expect(await db.query.externalLinkTable.findMany()).toHaveLength(0);
});

it("recovers a confirmed issue after a crash without sending another POST", async () => {
  const { context, taskId, event, link } = await setup();
  const send = vi.fn(async () => issue);
  const read = vi.fn(async () => issue);
  const create = () =>
    createIssueOnce(context, event, send, (result) => result.number, read);
  await expect(create()).resolves.toEqual({ issue, recovered: false });
  page("The issue footer was removed before the link committed");
  await expect(importIssues(context.projectId)).rejects.toMatchObject({
    status: 429,
  });
  await expect(create()).resolves.toMatchObject({ issue, recovered: true });
  expect(send).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledWith(12);
  await link();
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
  expect(await db.query.externalLinkTable.findMany()).toMatchObject([
    { taskId, externalId: "12" },
  ]);
});

it("recognizes a blank description from its footer and still detects a new body", async () => {
  const { context, event } = await setup();
  const submitted = { ...event, description: "  \n " };
  const result = { ...issue, body: `<sub>Task: ${event.taskId}</sub>` };
  const send = vi.fn(async () => result);
  const create = () =>
    createIssueOnce(
      context,
      submitted,
      send,
      (value) => value.number,
      async () => result,
    );
  await create();
  const recovered = await create();
  expect(issueCreationText(submitted, recovered).description).toBe(
    submitted.description,
  );
  expect(
    issueCreationText({ ...event, description: "New body" }, recovered)
      .description,
  ).toBe("");
  expect(send).toHaveBeenCalledOnce();
});

it("fingerprints the submitted text even if the task changes during the POST", async () => {
  const { context, event, link } = await setup();
  const submitted = {
    ...event,
    title: "Private export title",
    description: "Private export body" + "x".repeat(200_000),
  };
  await createIssueOnce(
    context,
    submitted,
    async () => {
      await db
        .update(schema.taskTable)
        .set({ title: "After", description: "After" })
        .where(eq(schema.taskTable.id, event.taskId));
      return 12;
    },
    (number) => number,
    vi.fn(),
  );
  const rows = await db.query.jobLeaseTable.findMany();
  expect(rows).toHaveLength(2);
  const receipt = rows.find(({ owner }) => owner === "12")!;
  const text = issueTextReceipt(receipt.name, 12, submitted);
  expect(rows).toContainEqual(expect.objectContaining(text));
  expect(text.owner).toMatch(/^12:[A-Za-z0-9_-]{43}:[A-Za-z0-9_-]{43}$/);
  expect(JSON.stringify(rows)).not.toContain("Private export");
  await link();
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
});

it.each(["receipt", "task", "integration"])(
  "removes orphaned fingerprints after deleting the %s",
  async (removed) => {
    const { context, event } = await setup();
    await createIssueOnce(
      context,
      event,
      async () => 12,
      (number) => number,
      vi.fn(),
    );
    await db.update(schema.jobLeaseTable).set({ expiresAt: new Date(0) });
    await cleanupIssueTextReceipts();
    expect(await db.query.jobLeaseTable.findMany()).toHaveLength(2);
    if (removed === "task")
      await db
        .delete(schema.taskTable)
        .where(eq(schema.taskTable.id, event.taskId));
    else if (removed === "integration")
      await db
        .delete(schema.integrationTable)
        .where(eq(schema.integrationTable.id, context.integrationId));
    else
      await db
        .delete(schema.jobLeaseTable)
        .where(eq(schema.jobLeaseTable.owner, "12"));
    await cleanupIssueTextReceipts();
    const remaining = await db.query.jobLeaseTable.findMany();
    expect(remaining.map(({ owner }) => owner)).toEqual(
      removed === "receipt" ? [] : ["12"],
    );
  },
);

it("cannot publish fingerprints when another worker owns the receipt", async () => {
  const { context, event } = await setup();
  const send = vi.fn(async () => {
    await db.update(schema.jobLeaseTable).set({ owner: "pending:replacement" });
    return 12;
  });
  const create = () =>
    createIssueOnce(context, event, send, (number) => number, vi.fn());
  await expect(create()).rejects.toThrow("receipt changed");
  await expect(create()).rejects.toThrow("needs reconciliation");
  expect(send).toHaveBeenCalledOnce();
  expect(await db.query.jobLeaseTable.findMany()).toMatchObject([
    { owner: "pending:replacement" },
  ]);
});

it("discards stale fingerprints before a replacement POST starts", async () => {
  const { context, event } = await setup();
  await createIssueOnce(
    context,
    event,
    async () => 12,
    (number) => number,
    vi.fn(),
  );
  await db
    .update(schema.jobLeaseTable)
    .set({ owner: "retry", expiresAt: new Date(0) })
    .where(eq(schema.jobLeaseTable.owner, "12"));
  await expect(
    createIssueOnce(
      context,
      event,
      async () => {
        expect(await db.query.jobLeaseTable.findMany()).toMatchObject([
          { owner: expect.stringMatching(/^pending:/) },
        ]);
        throw Object.assign(new Error("Rejected"), { status: 401 });
      },
      () => 12,
      vi.fn(),
    ),
  ).rejects.toThrow("Rejected");
  expect(await db.query.jobLeaseTable.findMany()).toHaveLength(0);
});

it("refuses a stale receipt after the integration changes repositories", async () => {
  const { context, event, link } = await setup();
  const send = vi.fn(async () => issue);
  const read = vi.fn(async () => issue);
  await createIssueOnce(context, event, send, (result) => result.number, read);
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
    createIssueOnce(context, event, send, (result) => result.number, read),
  ).rejects.toThrow("target changed");
  expect(send).toHaveBeenCalledOnce();
  expect(await db.query.externalLinkTable.findMany()).toHaveLength(0);
  const nextIssue = await createIssueOnce(
    next,
    event,
    async () => 17,
    (result) => result,
    vi.fn(),
  );
  expect(nextIssue).toEqual({ issue: 17, recovered: false });
  expect(read).not.toHaveBeenCalled();
});

it("rolls back the receipt claim if another task already owns the issue", async () => {
  const { context, event, link } = await setup();
  await createIssueOnce(
    context,
    event,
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
  const receipts = await db.query.jobLeaseTable.findMany();
  expect(receipts).toHaveLength(2);
  const receipt = receipts.find(({ owner }) => owner === "12")!;
  expect(receipts).toContainEqual(
    expect.objectContaining(issueTextReceipt(receipt.name, 12, event)),
  );
  expect(await db.query.externalLinkTable.findMany()).toMatchObject([
    { taskId: existing!.id },
  ]);
});

it.each([
  { status: 401 },
  { cause: { code: "ECONNREFUSED" } },
  { code: "ENOTFOUND" },
])("does not strand setup or connection failures %o", async (error) => {
  const { context, event } = await setup();
  await expect(
    createIssueOnce(
      context,
      event,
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
      event,
      async () => 12,
      (result) => result,
      vi.fn(),
    ),
  ).resolves.toEqual({ issue: 12, recovered: false });
});

it.each(["gitea", "gitlab"] as const)(
  "releases a blocked %s destination and honors an actual HTTP retry header",
  async (type) => {
    const { context, event } = await setup();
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
        event,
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
