import { eq, sql } from "drizzle-orm";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { publishEvent } from "../../apps/api/src/events";
import { createApp } from "../../apps/api/src/index";
import { initializePlugins } from "../../apps/api/src/plugins";
import { defaultSyncRules } from "../../apps/api/src/plugins/sync/rules";
import { reconcileProjectSync } from "../../apps/api/src/plugins/sync/reconcile";
import { resetTestDatabase } from "./helpers/database";
import {
  createFakeForge,
  issueWebhook,
  pullRequestWebhook,
} from "./helpers/fake-forge";
import { insertFixture } from "./helpers/fixtures";
import { type Repository, repositoryClient } from "./helpers/repositories";

const remote = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("../../apps/api/src/import/destination-fetch", () => ({
  destinationFetch: remote.fetch,
}));

let forge: ReturnType<typeof createFakeForge>;
beforeAll(initializePlugins);
beforeEach(async () => {
  await resetTestDatabase();
  vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
  forge = createFakeForge();
  remote.fetch.mockImplementation(forge.fetch);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each(["gitea", "gitlab"] as const)("%s repositories", (provider) => {
  async function setup() {
    const client = await repositoryClient(createApp().app, provider);
    const web = await client.connected("team/web");
    const api = await client.connected("team/api");
    await insertFixture(schema.workflowRuleTable, {
      projectId: client.project.id,
      integrationType: provider,
      eventType: "issue_closed",
      columnId: client.columns.done.id,
    });
    const deliver = async (target: Repository, request: RequestInit) => {
      const response = await createApp().app.request(
        `/api/${provider}-integration/webhook/${target.id}`,
        request,
      );
      expect(response.status).toBe(200);
    };
    const issue = (
      target: Repository,
      action: "opened" | "closed" = "opened",
    ) =>
      deliver(
        target,
        issueWebhook({
          provider,
          action,
          number: 12,
          repository: target.id === web.id ? "team/web" : "team/api",
          title: target.id === web.id ? "Web issue" : "API issue",
          secret: target.webhookSecret,
        }),
      );
    const createTask = async (number = 90) => {
      const task = await insertFixture(schema.taskTable, {
        projectId: client.project.id,
        title: "Kaneo task",
        number,
        status: "to-do",
      });
      return { ...task, event: { ...task, taskId: task.id, userId: "" } };
    };
    return { ...client, web, api, deliver, issue, createTask };
  }
  const links = () =>
    db.query.externalLinkTable.findMany({ with: { task: true } });

  it("keeps issue 12 of both repositories apart", async () => {
    const f = await setup();
    await f.issue(f.web);
    await f.issue(f.api);
    await f.issue(f.api);
    const linked = await links();
    expect(
      linked
        .map((link) => [link.integrationId, link.externalId, link.task?.title])
        .sort(),
    ).toEqual(
      [
        [f.web.id, "12", "Web issue"],
        [f.api.id, "12", "API issue"],
      ].sort(),
    );
    expect(await db.query.taskTable.findMany()).toHaveLength(2);

    await f.issue(f.api, "closed");
    const tasks = await db.query.taskTable.findMany();
    expect(
      Object.fromEntries(tasks.map(({ title, status }) => [title, status])),
    ).toEqual({ "Web issue": "to-do", "API issue": "done" });

    // Reconciling every unlinked task must not copy an issue to the other side.
    await db.update(schema.integrationTable).set({
      config: sql`(config::jsonb || ${JSON.stringify({ createIssues: true, syncRules: defaultSyncRules })}::jsonb)::text`,
    });
    await reconcileProjectSync(f.project.id);
    expect(
      forge.writes.filter((write) => /^POST .*\/issues$/.test(write)),
    ).toEqual([]);
  });

  it("sends a task's changes only to the repository of its issue", async () => {
    const f = await setup();
    forge.issuesOf("team/web").push({
      number: 12,
      title: "Web issue",
      body: "",
      state: "open",
    });
    forge.issuesOf("team/api").push({
      number: 12,
      title: "API issue",
      body: "",
      state: "open",
    });
    await f.issue(f.web);
    await f.issue(f.api);
    const task = (await links()).find(
      (link) => link.integrationId === f.api.id,
    )?.task;
    forge.writes.length = 0;
    const response = await f.call(`/task/title/${task?.id}`, "PUT", {
      title: "Renamed in Kaneo",
    });
    expect(response.status).toBe(200);
    await vi.waitFor(() =>
      expect(forge.issuesOf("team/api")[0]?.title).toBe("Renamed in Kaneo"),
    );
    expect(forge.issuesOf("team/web")[0]?.title).toBe("Web issue");
    expect(forge.writes.join()).not.toContain("team/web");
  });

  it("links pull requests with the same number to their own tasks", async () => {
    const f = await setup();
    const first = await f.createTask(1);
    const second = await f.createTask(2);
    const pull = (target: Repository, repository: string, branch: string) =>
      f.deliver(
        target,
        pullRequestWebhook({
          provider,
          repository,
          branch,
          number: 12,
          title: `Change in ${repository}`,
          secret: target.webhookSecret,
        }),
      );
    await pull(f.web, "team/web", "kan-1");
    await pull(f.api, "team/api", "kan-2");
    expect(
      (await links()).map((link) => [link.taskId, link.integrationId]).sort(),
    ).toEqual(
      [
        [first.id, f.web.id],
        [second.id, f.api.id],
      ].sort(),
    );
  });

  it("creates one issue for a new task, in the first repository", async () => {
    const f = await setup();
    await f.update({ createIssues: true }, f.api.id);
    const task = await f.createTask();
    await publishEvent("task.created", task.event, { waitForHandlers: true });
    await Promise.all([
      reconcileProjectSync(f.project.id, f.web.id),
      reconcileProjectSync(f.project.id, f.api.id),
    ]);
    expect(forge.issuesOf("team/web")).toHaveLength(1);
    expect(forge.issuesOf("team/api")).toHaveLength(0);
    expect(await links()).toMatchObject([
      { taskId: task.id, integrationId: f.web.id },
    ]);
  });

  it("creates issues in the repository that is set to receive them", async () => {
    const f = await setup();
    await f.update({ createIssues: false }, f.web.id);
    const local = await f.createTask(1);
    await publishEvent("task.created", local.event, { waitForHandlers: true });
    expect(await links()).toEqual([]);
    await f.update({ createIssues: true }, f.api.id);
    const task = await f.createTask(2);
    await publishEvent("task.created", task.event, { waitForHandlers: true });
    expect(await links()).toMatchObject([
      { taskId: task.id, integrationId: f.api.id },
    ]);
  });

  it("imports and filters each repository on its own", async () => {
    const f = await setup();
    for (const repository of ["team/web", "team/api"])
      forge.issuesOf(repository).push({
        number: 12,
        title: `Imported from ${repository}`,
        body: "",
        state: "open",
      });
    const importFrom = (integrationId?: string) =>
      f.call(`/${provider}-integration/import-issues`, "POST", {
        projectId: f.project.id,
        integrationId,
      });
    expect((await importFrom()).status).toBe(409);
    expect(await (await importFrom(f.api.id)).json()).toMatchObject({
      imported: 1,
    });
    expect(await links()).toMatchObject([
      { integrationId: f.api.id, task: { title: "Imported from team/api" } },
    ]);

    const rules = {
      incoming: { mode: "labels", match: "any", labels: ["kaneo"] },
      outgoing: { mode: "all" },
    };
    const path = `/integration-sync/project/${f.project.id}/${provider}`;
    expect((await f.call(path)).status).toBe(409);
    const query = `?integrationId=${f.web.id}`;
    const preview = await f.call(`${path}/preview${query}`, "POST", { rules });
    expect(preview.status).toBe(200);
    const { previewToken, willCreate } = await preview.json();
    // The imported task already has its issue in the other repository.
    expect(willCreate).toBe(0);
    const saved = await f.call(`${path}${query}`, "PATCH", {
      rules,
      previewToken,
    });
    expect(saved.status).toBe(200);
    const stored = await db.query.integrationTable.findMany({
      where: eq(schema.integrationTable.projectId, f.project.id),
    });
    expect(
      Object.fromEntries(
        stored.map(({ id, config }) => [id, JSON.parse(config).syncRules]),
      ),
    ).toEqual({ [f.web.id]: rules, [f.api.id]: undefined });
  });
});
