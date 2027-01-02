import type { createApp } from "../../../apps/api/src/index";
import { mockAuthenticatedSession } from "./auth";
import type { ForgeProvider } from "./fake-forge";
import { createProjectFixture, createWorkspaceMember } from "./fixtures";

type App = ReturnType<typeof createApp>["app"];
export type Repository = {
  id: string;
  createIssues: boolean;
  webhookSecret: string;
  maskedAccessToken: string;
  isActive: boolean;
};
type Overrides = { baseUrl?: string; accessToken?: string };

/** A project owner with typed calls for one provider's repository routes. */
export async function repositoryClient(app: App, provider: ForgeProvider) {
  const owner = await createWorkspaceMember({ role: "owner" });
  const { project, columns } = await createProjectFixture({
    workspaceId: owner.workspace.id,
    slug: "KAN",
  });
  mockAuthenticatedSession(owner.user);
  const call = (path: string, method = "GET", body?: unknown) =>
    app.request(`/api${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const path = `/${provider}-integration/project/${project.id}`;
  const only = (integrationId?: string) =>
    integrationId ? `${path}?integrationId=${integrationId}` : path;
  const connect = (repository: string, overrides: Overrides = {}) => {
    const [repositoryOwner, repositoryName] = repository.split("/");
    return call(path, "POST", {
      baseUrl: `https://${provider}.test`,
      accessToken: "forge-secret-token",
      ...(provider === "gitea"
        ? { repositoryOwner, repositoryName }
        : { projectPath: repository }),
      ...overrides,
    });
  };
  return {
    owner,
    project,
    columns,
    call,
    connect,
    async connected(repository: string) {
      const response = await connect(repository);
      if (response.status !== 200) throw new Error(await response.text());
      return (await response.json()) as Repository;
    },
    async list() {
      return (await (
        await call(`${path}/integrations`)
      ).json()) as Repository[];
    },
    get: (id?: string) => call(only(id)),
    update: (body: unknown, id?: string) => call(only(id), "PATCH", body),
    disconnect: (id?: string) => call(only(id), "DELETE"),
  };
}
