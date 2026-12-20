import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import getActivities from "../../apps/api/src/activity/controllers/get-activities";
import getWorkspaceActivities from "../../apps/api/src/activity/controllers/get-workspace-activities";
import db, { schema } from "../../apps/api/src/database";
import { handleGiteaIssueClosed } from "../../apps/api/src/plugins/gitea/webhooks/issue-closed";
import { handleGiteaIssueReopened } from "../../apps/api/src/plugins/gitea/webhooks/issue-reopened";
import { handleGiteaPullRequestClosed } from "../../apps/api/src/plugins/gitea/webhooks/pull-request-closed";
import { handleGiteaPullRequestOpened } from "../../apps/api/src/plugins/gitea/webhooks/pull-request-opened";
import { handleGiteaPush } from "../../apps/api/src/plugins/gitea/webhooks/push";
import { updateTaskStatus } from "../../apps/api/src/plugins/github/services/task-service";
import { githubActor } from "../../apps/api/src/plugins/github/utils/webhook-actor";
import { handleIssueClosed } from "../../apps/api/src/plugins/github/webhooks/issue-closed";
import { handleIssueReopened } from "../../apps/api/src/plugins/github/webhooks/issue-reopened";
import { handlePullRequestClosed } from "../../apps/api/src/plugins/github/webhooks/pull-request-closed";
import { handlePullRequestOpened } from "../../apps/api/src/plugins/github/webhooks/pull-request-opened";
import { handlePush } from "../../apps/api/src/plugins/github/webhooks/push";
import { handleGitlabIssueClosed } from "../../apps/api/src/plugins/gitlab/webhooks/issue-closed";
import { handleGitlabIssueReopened } from "../../apps/api/src/plugins/gitlab/webhooks/issue-reopened";
import { handleGitlabIssueUpdated } from "../../apps/api/src/plugins/gitlab/webhooks/issue-updated";
import { handleGitlabMergeRequestClosed } from "../../apps/api/src/plugins/gitlab/webhooks/merge-request-closed";
import { handleGitlabMergeRequestOpened } from "../../apps/api/src/plugins/gitlab/webhooks/merge-request-opened";
import { handleGitlabPush } from "../../apps/api/src/plugins/gitlab/webhooks/push";
import { recordTaskMutation } from "../../apps/api/src/task/controllers/task-mutation-effects";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const remote = vi.hoisted(() => ({ issueState: "open" }));

vi.mock("../../apps/api/src/plugins/github/utils/github-app", () => ({
  getVerifiedInstallationOctokit: async () => ({
    rest: {
      issues: {
        get: async () => ({
          data: {
            state: remote.issueState,
            updated_at: new Date().toISOString(),
          },
        }),
      },
    },
  }),
  getGithubApp: async () => null,
}));

vi.mock("../../apps/api/src/plugins/gitea/utils/gitea-api", () => ({
  createGiteaClient: () => ({
    getIssue: async () => ({
      state: remote.issueState,
      updated_at: new Date().toISOString(),
    }),
  }),
}));

type Provider = "github" | "gitea" | "gitlab";

const avatar = (name: string) => `https://avatars.example/${name}`;

async function createLinkedTask(provider: Provider) {
  const { user, workspace } = await createWorkspaceMember();
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
    slug: "KAN",
  });
  await db.insert(schema.workflowRuleTable).values(
    (
      [
        ["branch_push", columns.inProgress],
        ["pr_opened", columns.inReview],
        ["pr_merged", columns.done],
        ["issue_reopened", columns.inProgress],
        ["issue_closed", columns.done],
      ] as const
    ).map(([eventType, column]) => ({
      projectId: project.id,
      integrationType: provider,
      eventType,
      columnId: column.id,
    })),
  );
  const [integration] = await db
    .insert(schema.integrationTable)
    .values({
      projectId: project.id,
      type: provider,
      isActive: true,
      config: JSON.stringify({
        baseUrl: "https://git.example",
        accessToken: "test-only",
        repositoryOwner: "owner",
        repositoryName: "repo",
        projectPath: "owner/repo",
        installationId: 10,
        repositoryId: 20,
        verifiedGithubAccountId: "123",
        verifiedByUserId: user.id,
        branchPattern: "{slug}-{number}",
      }),
    })
    .returning();
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      number: 1,
      title: "Tracked task",
      status: "to-do",
      columnId: columns.todo.id,
      position: 0,
    })
    .returning();
  await db.insert(schema.externalLinkTable).values({
    taskId: task.id,
    integrationId: integration.id,
    resourceType: "issue",
    externalId: "1",
    url: "https://git.example/owner/repo/issues/1",
    metadata: JSON.stringify({ state: "closed" }),
  });
  return { integration, task, workspace, user };
}

async function statusActivities(taskId: string, count: number) {
  const rows = await db
    .select()
    .from(schema.activityTable)
    .where(
      and(
        eq(schema.activityTable.taskId, taskId),
        eq(schema.activityTable.type, "status_changed"),
      ),
    );
  expect(rows).toHaveLength(count);
  return rows;
}

function describeChanges(
  rows: (typeof schema.activityTable.$inferSelect)[],
): string[] {
  return rows
    .map((row) => {
      const { oldStatus, newStatus } = row.eventData as Record<string, string>;
      return `${oldStatus} -> ${newStatus} by ${row.externalUserName} (${row.externalSource}, ${row.externalUserAvatar}, user ${row.userId})`;
    })
    .sort();
}

const githubRepository = {
  id: 20,
  owner: { login: "owner" },
  name: "repo",
  full_name: "owner/repo",
  html_url: "https://git.example/owner/repo",
};
const giteaRepository = {
  owner: { login: "owner" },
  name: "repo",
  html_url: "https://git.example/owner/repo",
};
const gitlabProject = {
  name: "repo",
  path_with_namespace: "owner/repo",
  web_url: "https://git.example/owner/repo",
};

const githubSender = (login: string) => ({ login, avatar_url: avatar(login) });
const giteaSender = (login: string) => ({ login, avatar_url: avatar(login) });
const gitlabUser = (username: string) => ({
  name: `${username} full name`,
  username,
  avatar_url: avatar(username),
});

const pullRequest = {
  number: 7,
  title: "PR",
  html_url: "https://git.example/owner/repo/pull/7",
  head: { ref: "KAN-1-fix" },
};
const issue = {
  number: 1,
  title: "Tracked task",
  html_url: "https://git.example/owner/repo/issues/1",
};
const mergeRequest = {
  iid: 7,
  title: "MR",
  url: "https://git.example/owner/repo/-/merge_requests/7",
  source_branch: "KAN-1-fix",
};
const gitlabIssue = {
  iid: 1,
  title: "Tracked task",
  url: "https://git.example/owner/repo/-/issues/1",
};

async function runWebhooks(provider: Provider, integrationId: string) {
  if (provider === "github") {
    await handlePush({
      ref: "refs/heads/KAN-1-fix",
      after: "abc",
      installation: { id: 10 },
      repository: githubRepository,
      sender: githubSender("pusher"),
    });
    await handlePullRequestOpened({
      action: "opened",
      installation: { id: 10 },
      repository: githubRepository,
      pull_request: {
        ...pullRequest,
        body: null,
        state: "open",
        draft: false,
        merged: false,
        user: { login: "opener" },
      },
      sender: githubSender("opener"),
    });
    await handlePullRequestClosed({
      action: "closed",
      installation: { id: 10 },
      repository: githubRepository,
      pull_request: {
        ...pullRequest,
        state: "closed",
        merged: true,
        merged_at: new Date().toISOString(),
      },
      sender: githubSender("merger"),
    });
    remote.issueState = "open";
    await handleIssueReopened({
      action: "reopened",
      installation: { id: 10 },
      repository: githubRepository,
      issue: { ...issue, state: "open" },
      sender: githubSender("reopener"),
    });
    remote.issueState = "closed";
    await handleIssueClosed({
      action: "closed",
      installation: { id: 10 },
      repository: githubRepository,
      issue: { ...issue, state: "closed" },
      sender: githubSender("closer"),
    });
    return;
  }

  if (provider === "gitea") {
    await handleGiteaPush(
      {
        ref: "refs/heads/KAN-1-fix",
        after: "abc",
        repository: giteaRepository,
        sender: giteaSender("pusher"),
      },
      integrationId,
    );
    await handleGiteaPullRequestOpened(
      {
        action: "opened",
        repository: giteaRepository,
        pull_request: {
          ...pullRequest,
          body: null,
          state: "open",
          user: { login: "opener" },
        },
        sender: giteaSender("opener"),
      },
      integrationId,
    );
    await handleGiteaPullRequestClosed(
      {
        action: "closed",
        repository: giteaRepository,
        pull_request: {
          ...pullRequest,
          state: "closed",
          merged: true,
          merged_at: new Date().toISOString(),
        },
        sender: giteaSender("merger"),
      },
      integrationId,
    );
    remote.issueState = "open";
    await handleGiteaIssueReopened(
      {
        action: "reopened",
        repository: giteaRepository,
        issue: { ...issue, state: "open" },
        sender: giteaSender("reopener"),
      },
      integrationId,
    );
    remote.issueState = "closed";
    await handleGiteaIssueClosed(
      {
        action: "closed",
        repository: giteaRepository,
        issue: { ...issue, state: "closed" },
        sender: giteaSender("closer"),
      },
      integrationId,
    );
    return;
  }

  await handleGitlabPush(
    {
      ref: "refs/heads/KAN-1-fix",
      after: "abc",
      project: gitlabProject,
      user_name: "pusher full name",
      user_username: "pusher",
      user_avatar: avatar("pusher"),
    },
    integrationId,
  );
  await handleGitlabMergeRequestOpened(
    {
      object_attributes: {
        ...mergeRequest,
        description: null,
        state: "opened",
        draft: false,
      },
      project: gitlabProject,
      user: gitlabUser("opener"),
    },
    integrationId,
  );
  await handleGitlabMergeRequestClosed(
    {
      object_attributes: { ...mergeRequest, state: "merged", action: "merge" },
      project: gitlabProject,
      user: gitlabUser("merger"),
    },
    integrationId,
  );
  await handleGitlabIssueReopened(
    {
      object_attributes: { ...gitlabIssue, state: "opened", action: "reopen" },
      project: gitlabProject,
      user: gitlabUser("reopener"),
    },
    integrationId,
  );
  await handleGitlabIssueClosed(
    {
      object_attributes: { ...gitlabIssue, state: "closed", action: "close" },
      project: gitlabProject,
      user: gitlabUser("closer"),
    },
    integrationId,
  );
}

beforeEach(async () => {
  await resetTestDatabase();
  remote.issueState = "open";
});

describe("status changes from forge webhooks", () => {
  it("rolls the webhook actor back with its task mutation", async () => {
    const { task } = await createLinkedTask("github");
    const actor = githubActor(githubSender("pusher"));
    await expect(
      db.transaction(async (tx) => {
        await updateTaskStatus(task.id, "in-progress", tx, actor);
        expect(await tx.query.activityTable.findFirst()).toMatchObject({
          taskId: task.id,
          userId: null,
          externalSource: "github",
          externalUserName: "pusher",
        });
        throw new Error("rollback after status update");
      }),
    ).rejects.toThrow("rollback after status update");
    await statusActivities(task.id, 0);
    expect(await db.query.taskTable.findFirst()).toMatchObject({
      id: task.id,
      status: "to-do",
    });
  });

  it("does not attribute a member's activity to a supplied external actor", async () => {
    const { task, user } = await createLinkedTask("github");
    await db.transaction((tx) =>
      recordTaskMutation(tx, task, { status: "in-progress" }, user.id, {
        externalActor: githubActor(githubSender("pusher")),
      }),
    );
    const [row] = await statusActivities(task.id, 1);
    expect(row).toMatchObject({
      userId: user.id,
      externalSource: null,
      externalUserName: null,
      externalUserAvatar: null,
    });
  });

  it.each(["github", "gitea", "gitlab"] as const)(
    "%s records the webhook sender as the activity actor",
    async (provider) => {
      const { integration, task, workspace, user } =
        await createLinkedTask(provider);

      await runWebhooks(provider, integration.id);

      const rows = await statusActivities(task.id, 5);
      const brand = { github: "GitHub", gitea: "Gitea", gitlab: "GitLab" }[
        provider
      ];
      for (const feed of [
        await getActivities(task.id, user.id),
        await getWorkspaceActivities(workspace.id, user.id),
      ]) {
        expect(feed).toContainEqual(
          expect.objectContaining({
            userId: null,
            externalUserName: `${brand} · pusher`,
          }),
        );
      }
      expect(describeChanges(rows)).toEqual(
        [
          ["to-do", "in-progress", "pusher"],
          ["in-progress", "in-review", "opener"],
          ["in-review", "done", "merger"],
          ["done", "in-progress", "reopener"],
          ["in-progress", "done", "closer"],
        ]
          .map(
            ([from, to, name]) =>
              `${from} -> ${to} by ${name} (${provider}, ${avatar(name)}, user null)`,
          )
          .sort(),
      );
    },
  );

  it("gitlab records who changed a status label", async () => {
    const { integration, task } = await createLinkedTask("gitlab");
    const label = (title: string) => ({ title, color: "#123456" });

    await handleGitlabIssueUpdated(
      {
        object_attributes: {
          ...gitlabIssue,
          description: null,
          action: "update",
        },
        project: gitlabProject,
        user: gitlabUser("labeler"),
        changes: {
          labels: {
            previous: [label("status:to-do")],
            current: [label("status:in-progress")],
          },
        },
      },
      integration.id,
    );

    const rows = await statusActivities(task.id, 1);
    expect(describeChanges(rows)).toEqual([
      `to-do -> in-progress by labeler (gitlab, ${avatar("labeler")}, user null)`,
    ]);
  });

  it("still records the status change when the sender's name can't be stored", async () => {
    const { integration, task } = await createLinkedTask("gitlab");

    await handleGitlabPush(
      {
        ref: "refs/heads/KAN-1-fix",
        after: "abc",
        project: gitlabProject,
        user_username: "push\u0000er",
        user_avatar: avatar("pusher"),
      },
      integration.id,
    );

    const [row] = await statusActivities(task.id, 1);
    expect(row).toMatchObject({
      eventData: { oldStatus: "to-do", newStatus: "in-progress" },
      externalUserName: null,
      externalSource: null,
    });
  });

  it("leaves the actor empty when the webhook names no sender", async () => {
    const { task } = await createLinkedTask("github");

    await handlePush({
      ref: "refs/heads/KAN-1-fix",
      after: "abc",
      installation: { id: 10 },
      repository: githubRepository,
    });

    const [row] = await statusActivities(task.id, 1);
    expect(row).toMatchObject({
      userId: null,
      externalUserName: null,
      externalUserAvatar: null,
      externalSource: null,
    });
  });
});
