import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import { createFakeForge } from "./helpers/fake-forge";
import { createWorkspaceMember, insertFixture } from "./helpers/fixtures";
import { schema } from "../../apps/api/src/database";
import { repositoryClient } from "./helpers/repositories";

const remote = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("../../apps/api/src/import/destination-fetch", () => ({
  destinationFetch: remote.fetch,
}));

let forge: ReturnType<typeof createFakeForge>;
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
  const setup = () => repositoryClient(createApp().app, provider);

  it("configures and disconnects each repository on its own", async () => {
    const client = await setup();
    const first = await client.connected("team/web");
    expect((await client.update({ createIssues: true })).status).toBe(200);
    const second = await client.connected("team/api");

    expect(second.webhookSecret).not.toBe(first.webhookSecret);
    const connected = await client.list();
    expect(connected.map(({ id }) => id)).toEqual([first.id, second.id]);
    expect(connected.map(({ createIssues }) => createIssues)).toEqual([
      true,
      false,
    ]);
    expect(JSON.stringify(connected)).not.toContain("forge-secret-token");
    expect(await (await client.get()).json()).toMatchObject({ id: first.id });
    expect(await (await client.get(second.id)).json()).toMatchObject({
      id: second.id,
    });

    expect((await client.update({ isActive: false })).status).toBe(409);
    expect((await client.disconnect()).status).toBe(409);
    expect(
      (await client.update({ isActive: false, createIssues: true }, second.id))
        .status,
    ).toBe(200);
    expect(await client.list()).toMatchObject([
      { isActive: true, createIssues: true },
      { isActive: false, createIssues: true },
    ]);

    expect((await client.disconnect(first.id)).status).toBe(200);
    expect((await client.list()).map(({ id }) => id)).toEqual([second.id]);
    // One repository left: requests without an ID work as they always did.
    expect((await client.update({ isActive: true })).status).toBe(200);
    expect((await client.disconnect()).status).toBe(200);
    expect(await client.list()).toEqual([]);
  });

  it("updates a repository that is connected again", async () => {
    const client = await setup();
    const first = await client.connected("team/web");
    const second = await client.connected("team/api");
    await client.update({ createIssues: true }, second.id);
    const again = await client.connected("Team/API");
    expect(again).toMatchObject({
      id: second.id,
      createIssues: true,
      webhookSecret: second.webhookSecret,
    });
    expect((await client.list()).map(({ id }) => id)).toEqual([
      first.id,
      second.id,
    ]);
  });

  it("connects a repository once when two requests race", async () => {
    const client = await setup();
    const responses = await Promise.all([
      client.connect("team/web"),
      client.connect("team/web"),
    ]);
    expect(responses.map(({ status }) => status)).toContain(200);
    expect(await client.list()).toHaveLength(1);
  });

  it("reuses a saved token only for the same server", async () => {
    const client = await setup();
    await client.connected("team/web");
    const reused = await client.connect("team/api", { accessToken: undefined });
    expect(reused.status).toBe(200);
    const elsewhere = await client.connect("team/docs", {
      accessToken: undefined,
      baseUrl: "https://elsewhere.test",
    });
    expect(elsewhere.status).toBe(400);
    expect(forge.requests.join()).not.toContain("elsewhere.test");
  });

  it("never reaches another project's repository", async () => {
    const other = await setup();
    const foreign = await other.connected("other/private");
    const client = await setup();
    await client.connected("team/web");
    const rules = `/integration-sync/project/${client.project.id}/${provider}`;

    expect(await (await client.get(foreign.id)).json()).toBeNull();
    const statuses = await Promise.all([
      client.update({ isActive: false }, foreign.id),
      client.disconnect(foreign.id),
      client.call(`${rules}?integrationId=${foreign.id}`),
      client.call(`/${provider}-integration/import-issues`, "POST", {
        projectId: client.project.id,
        integrationId: foreign.id,
      }),
    ]);
    expect(statuses.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
  });

  it("limits members without settings access to reading", async () => {
    const client = await setup();
    const { id } = await client.connected("team/web");
    const member = await createWorkspaceMember();
    await insertFixture(schema.workspaceUserTable, {
      workspaceId: client.owner.workspace.id,
      userId: member.user.id,
      role: "member",
      joinedAt: new Date(),
    });
    mockAuthenticatedSession(member.user);
    expect(await client.list()).toMatchObject([{ id, webhookSecret: "" }]);
    expect((await client.update({ isActive: false }, id)).status).toBe(403);
    expect((await client.disconnect(id)).status).toBe(403);
    expect((await client.connect("team/api")).status).toBe(403);

    mockAuthenticatedSession((await createWorkspaceMember()).user);
    expect((await client.list()) as unknown).not.toBeInstanceOf(Array);
  });
});
