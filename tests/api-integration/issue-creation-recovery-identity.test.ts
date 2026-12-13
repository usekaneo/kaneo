import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { handleTaskCreated as gitea } from "../../apps/api/src/plugins/gitea/events/task-created";
import { handleTaskCreated as github } from "../../apps/api/src/plugins/github/events/task-created";
import { handleTaskCreated as gitlab } from "../../apps/api/src/plugins/gitlab/events/task-created";
import { createIssueOnce } from "../../apps/api/src/plugins/sync/create-issue-once";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const mocks = vi.hoisted(() => ({ create: vi.fn(), get: vi.fn() }));
vi.mock("../../apps/api/src/plugins/github/utils/github-app", () => ({
  getGithubApp: () => ({}),
  getVerifiedInstallationOctokit: async () => ({ rest: { issues: mocks } }),
}));
vi.mock("../../apps/api/src/plugins/gitea/utils/gitea-api", () => ({
  createGiteaClient: () => ({ createIssue: mocks.create, getIssue: mocks.get }),
}));
vi.mock("../../apps/api/src/plugins/gitlab/utils/gitlab-api", () => ({
  createGitlabClient: () => ({
    createIssue: mocks.create,
    getIssue: mocks.get,
  }),
}));

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});

it.each([
  { provider: "github", invalid: { pull_request: {} } },
  {
    provider: "github",
    invalid: { repository_url: "https://api.github.com/repos/other/repo" },
  },
  {
    provider: "github",
    invalid: { html_url: "https://github.com/other/repo/issues/12" },
  },
  { provider: "gitea", invalid: { pull_request: {} } },
  { provider: "gitlab", invalid: { confidential: true } },
] as const)(
  "refuses to recover an unsafe $provider issue from a confirmed creation, $invalid",
  async ({ provider, invalid }) => {
    const { workspace, user } = await createWorkspaceMember();
    const { project, columns } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const projectId = project.id;
    const config = {
      ...(provider === "gitlab"
        ? { projectPath: "team/repo" }
        : { repositoryOwner: "team", repositoryName: "repo" }),
      ...(provider === "github"
        ? {
            repositoryId: 1,
            installationId: 2,
            verifiedGithubAccountId: "3",
            verifiedByUserId: user.id,
          }
        : { baseUrl: "https://git.example", accessToken: "fake-test-token" }),
    };
    const [integration] = await db
      .insert(schema.integrationTable)
      .values({
        projectId,
        type: provider,
        config: JSON.stringify(config),
        isActive: true,
      })
      .returning();
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId,
        title: "Export task",
        number: 1,
        status: "to-do",
        columnId: columns.todo.id,
      })
      .returning();
    const context = { integrationId: integration!.id, projectId, config };
    const taskId = task!.id;
    // Simulate process loss after the create response and before the link commit.
    await createIssueOnce(
      context,
      { taskId, title: task!.title, description: task!.description },
      async () => 12,
      (value) => value,
      async () => {
        throw new Error("Unexpected read during the original creation");
      },
    );
    const issue = {
      number: 12,
      iid: 12,
      state: "open",
      title: task!.title,
      html_url: "https://github.com/team/repo/issues/12",
      web_url: "https://git.example/team/repo/-/issues/12",
      ...invalid,
    };
    mocks.get.mockResolvedValue(
      provider === "github" ? { data: issue } : issue,
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await { github, gitea, gitlab }[provider](
        {
          projectId,
          taskId,
          userId: user.id,
          title: task!.title,
          priority: null,
          description: null,
          status: task!.status,
          number: 1,
        },
        context,
      );
      expect(mocks.get).toHaveBeenCalledTimes(1);
      expect(mocks.create).not.toHaveBeenCalled();
      expect(await db.query.externalLinkTable.findMany()).toEqual([]);
      expect(log).toHaveBeenCalledWith(expect.any(String), {
        stage: "issue_recovery",
        category: "unexpected",
        integrationId: integration!.id,
        taskId,
      });
    } finally {
      log.mockRestore();
    }
  },
);
