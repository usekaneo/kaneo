import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import * as events from "../../apps/api/src/events";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const provider = vi.hoisted(() => ({
  listIssues: vi.fn(),
  listIssueComments: vi.fn(async () => []),
  listIssueNotes: vi.fn(async () => []),
  listMergeRequests: vi.fn(async () => []),
  listPulls: vi.fn(async () => []),
}));
vi.mock(
  "../../apps/api/src/plugins/gitea/utils/gitea-api",
  async (original) => ({
    ...(await original<
      typeof import("../../apps/api/src/plugins/gitea/utils/gitea-api")
    >()),
    createGiteaClient: () => provider,
  }),
);
vi.mock(
  "../../apps/api/src/plugins/gitlab/utils/gitlab-api",
  async (original) => ({
    ...(await original<
      typeof import("../../apps/api/src/plugins/gitlab/utils/gitlab-api")
    >()),
    createGitlabClient: () => provider,
  }),
);
beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});
describe("issue import permissions", () => {
  it.each(["github", "gitea"])(
    "%s denies a create-only custom role",
    async (type) => {
      const member = await createWorkspaceMember({ role: "importer" });
      await db.insert(schema.workspaceRoleTable).values({
        workspaceId: member.workspace.id,
        role: "importer",
        permission: JSON.stringify({ task: ["create"] }),
      });
      const { project } = await createProjectFixture({
        workspaceId: member.workspace.id,
      });
      mockAuthenticatedSession(member.user);
      const { app } = createApp();
      const response = await app.request(
        `/api/${type}-integration/import-issues`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId: project.id }),
        },
      );
      expect(response.status).toBe(403);
      expect(provider.listIssues).not.toHaveBeenCalled();
    },
  );
  it.each(["gitea", "gitlab"])(
    "%s attributes imports to the authenticated member with create and update permissions",
    async (type) => {
      const member = await createWorkspaceMember({ role: "importer" });
      await db.insert(schema.workspaceRoleTable).values({
        workspaceId: member.workspace.id,
        role: "importer",
        permission: JSON.stringify({ task: ["create", "update"] }),
      });
      const { project } = await createProjectFixture({
        workspaceId: member.workspace.id,
      });
      await db.insert(schema.integrationTable).values({
        projectId: project.id,
        type,
        config: JSON.stringify({
          baseUrl: "https://git.example",
          projectPath: "owner/repo",
          accessToken: "fake-test-token",
          repositoryOwner: "owner",
          repositoryName: "repo",
        }),
      });
      mockAuthenticatedSession(member.user);
      const { app } = createApp();
      const publish = vi
        .spyOn(events, "publishEvent")
        .mockResolvedValue(undefined);
      const url = "https://git.example/owner/repo/issues/1";
      provider.listIssues.mockResolvedValue([
        {
          title: "Imported issue",
          labels: [],
          currentUserId: "remote-user",
          ...(type === "gitea"
            ? {
                number: 1,
                state: "open",
                html_url: url,
                user: { login: "author" },
              }
            : {
                iid: 1,
                state: "opened",
                web_url: url,
                author: { username: "author" },
              }),
        },
      ]);
      const response = await app.request(
        `/api/${type}-integration/import-issues`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: project.id,
            currentUserId: "spoofed",
          }),
        },
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ imported: 1 });
      expect(provider.listIssues).toHaveBeenCalled();
      expect(publish).toHaveBeenCalledWith(
        "task.created",
        expect.objectContaining({ currentUserId: member.user.id, userId: "" }),
      );
    },
  );
});
