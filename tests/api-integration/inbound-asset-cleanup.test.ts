import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import createActivity from "../../apps/api/src/activity/controllers/create-activity";
import db, { schema } from "../../apps/api/src/database";
import { handleGiteaIssueCommentCreated } from "../../apps/api/src/plugins/gitea/webhooks/issue-comment-created";
import { handleGiteaIssueEdited } from "../../apps/api/src/plugins/gitea/webhooks/issue-edited";
import { writeInboundTaskField } from "../../apps/api/src/plugins/github/services/apply-observed-task-value";
import { withIntegrationLink } from "../../apps/api/src/plugins/github/services/with-integration-link";
import { handleIssueCommentCreated } from "../../apps/api/src/plugins/github/webhooks/issue-comment-created";
import { handleIssueEdited } from "../../apps/api/src/plugins/github/webhooks/issue-edited";
import { handleGitlabIssueUpdated } from "../../apps/api/src/plugins/gitlab/webhooks/issue-updated";
import { handleGitlabNoteCreated } from "../../apps/api/src/plugins/gitlab/webhooks/note-created";
import { orphanLeaseName } from "../../apps/api/src/storage/cleanup-assets";
import { retryStorageCleanup } from "../../apps/api/src/storage/cleanup-queue";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

vi.mock("../../apps/api/src/events", () => ({ publishEvent: vi.fn() }));
vi.mock("../../apps/api/src/storage/s3", () => ({ deleteS3Object: vi.fn() }));

const providers = ["github", "gitea", "gitlab"] as const;
const url = "/api/asset/diagram1";
const description = `![diagram](${url})`;

beforeEach(async () => {
  await resetTestDatabase();
});

async function fixture(provider: (typeof providers)[number]) {
  const { workspace, user } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const baseUrl = `https://${provider}.example`;
  const [integration] = await db
    .insert(schema.integrationTable)
    .values({
      projectId: project.id,
      type: provider,
      config: JSON.stringify({
        repositoryOwner: "owner",
        repositoryName: "repo",
        installationId: 1,
        repositoryId: 2,
        verifiedGithubAccountId: "3",
        verifiedByUserId: user.id,
        baseUrl,
        projectPath: "owner/repo",
      }),
    })
    .returning();
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      title: "Diagram",
      projectId: project.id,
      description,
    })
    .returning();
  const [asset] = await db
    .insert(schema.assetTable)
    .values({
      id: "diagram1",
      taskId: task.id,
      projectId: project.id,
      workspaceId: workspace.id,
      objectKey: "diagram.png",
      filename: "diagram.png",
      mimeType: "image/png",
      size: 1,
      createdBy: user.id,
    })
    .returning();
  const issueUrl = `${baseUrl}/owner/repo/issues/1`;
  const [link] = await db
    .insert(schema.externalLinkTable)
    .values({
      taskId: task.id,
      integrationId: integration.id,
      resourceType: "issue",
      externalId: "1",
      url: issueUrl,
    })
    .returning();
  const source = {
    installation: { id: 1 },
    repository: {
      id: 2,
      name: "repo",
      full_name: "owner/repo",
      owner: { login: "owner" },
      html_url: `${baseUrl}/owner/repo`,
    },
  };
  const gitlabProject = {
    name: "repo",
    web_url: source.repository.html_url,
    path_with_namespace: "owner/repo",
  };
  const remove = () => {
    if (provider === "gitlab")
      return handleGitlabIssueUpdated({
        project: gitlabProject,
        object_attributes: {
          iid: 1,
          title: task.title,
          description: "",
          url: issueUrl,
          action: "update",
        },
        changes: { description: { previous: description, current: "" } },
      });
    const handle =
      provider === "github" ? handleIssueEdited : handleGiteaIssueEdited;
    return handle({
      ...source,
      action: "edited",
      issue: { number: 1, title: task.title, body: "", html_url: issueUrl },
      changes: { body: { from: description } },
    });
  };
  const comment = () => {
    const commentUrl = `${issueUrl}#comment-1`;
    if (provider === "gitlab")
      return handleGitlabNoteCreated({
        project: gitlabProject,
        issue: { iid: 1 },
        object_attributes: {
          id: 1,
          noteable_type: "Issue",
          note: url,
          url: commentUrl,
        },
      });
    const handle =
      provider === "github"
        ? handleIssueCommentCreated
        : handleGiteaIssueCommentCreated;
    return handle({
      ...source,
      action: "created",
      issue: { number: 1 },
      comment: {
        id: 1,
        body: url,
        html_url: commentUrl,
        user: null,
        created_at: new Date().toISOString(),
      },
    });
  };
  const cleanup = async () => {
    const queued = await db
      .update(schema.jobLeaseTable)
      .set({ expiresAt: new Date(0) })
      .where(eq(schema.jobLeaseTable.name, orphanLeaseName(asset.objectKey)))
      .returning();
    expect(queued).toHaveLength(1);
    await retryStorageCleanup();
  };
  return { asset, remove, comment, cleanup, integration, link, task, user };
}

it.each(providers)(
  "preserves a %s attachment referenced by an incoming comment before cleanup",
  async (provider) => {
    const { asset, remove, comment, cleanup } = await fixture(provider);
    await remove();
    await comment();
    await cleanup();
    expect(await db.query.assetTable.findFirst()).toEqual(asset);
    expect(await db.query.activityTable.findFirst()).toMatchObject({
      content: url,
      externalSource: provider,
    });
  },
);

it.each(providers)(
  "rejects an incoming %s comment when cleanup won the task lock",
  async (provider) => {
    const { remove, comment, cleanup } = await fixture(provider);
    await remove();
    await cleanup();
    expect(await db.query.assetTable.findFirst()).toBeUndefined();
    await expect(comment()).rejects.toMatchObject({ status: 400 });
    expect(await db.query.activityTable.findFirst()).toBeUndefined();
  },
);

it("checks generic activities and replayed issue descriptions under the task lock", async () => {
  const { cleanup, integration, link, task, user } = await fixture("github");
  const replay = (value: string) =>
    withIntegrationLink(link, integration, (tx, afterCommit) =>
      writeInboundTaskField(
        tx,
        afterCommit,
        link,
        integration,
        "description",
        value,
      ),
    );
  await replay("");
  await cleanup();
  await expect(replay(description)).rejects.toMatchObject({ status: 400 });
  await expect(
    createActivity(task.id, "note", user.id, url),
  ).rejects.toMatchObject({ status: 400 });
  expect(await db.query.activityTable.findFirst()).toBeUndefined();
  expect(await db.query.taskTable.findFirst()).toMatchObject({
    description: "",
  });
});
