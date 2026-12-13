import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import deleteLabel from "../../apps/api/src/label/controllers/delete-label";
import { importIssueLabels } from "../../apps/api/src/plugins/sync/issue-labels";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const remove = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../apps/api/src/plugins/github/utils/sync-label-to-github", () => ({
  removeLabelFromGitHub: remove,
}));
vi.mock("../../apps/api/src/plugins/gitea/utils/sync-label-to-gitea", () => ({
  removeLabelFromGitea: remove,
}));
vi.mock("../../apps/api/src/plugins/gitlab/utils/sync-label-to-gitlab", () => ({
  removeLabelFromGitlab: remove,
}));

const migration = readFileSync(
  new URL(
    "../../apps/api/drizzle/0081_reconcile_253_maintenance.sql",
    import.meta.url,
  ),
  "utf8",
);

beforeEach(resetTestDatabase);

it("links existing catalog copies without promoting provider rows or widening a pending deletion", async () => {
  const { workspace } = await createWorkspaceMember();
  const foreign = await createWorkspaceMember();
  const localProject = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const foreignProject = await createProjectFixture({
    workspaceId: foreign.workspace.id,
  });
  const [local, late, other] = await db
    .insert(schema.taskTable)
    .values(
      [localProject.project, localProject.project, foreignProject.project].map(
        (project, index) => ({
          projectId: project.id,
          title: "Test",
          number: index + 1,
        }),
      ),
    )
    .returning();
  const defaults = { workspaceId: workspace.id, name: "Bug", color: "red" };
  const boundary = new Date("2026-01-01T00:00:00Z");
  await db.insert(schema.labelTable).values([
    { ...defaults, id: "catalog" },
    { ...defaults, id: "linked", taskId: local.id, color: "blue" },
    { ...defaults, id: "provider", taskId: local.id, name: "Private" },
    {
      ...defaults,
      id: "later-definition",
      name: "Personal",
      createdAt: new Date(boundary.getTime() + 1),
    },
    {
      ...defaults,
      id: "predates",
      name: "Personal",
      taskId: local.id,
      createdAt: boundary,
    },
    { ...defaults, id: "wrong-workspace", taskId: other.id },
    {
      ...defaults,
      id: "during",
      name: "Old",
      taskId: local.id,
      createdAt: boundary,
    },
    {
      ...defaults,
      id: "late",
      name: "Old",
      taskId: late.id,
      createdAt: new Date(boundary.getTime() + 1),
    },
    // The guard rejects new assignments once the root is marked.
    {
      ...defaults,
      id: "deleting",
      name: "Old",
      createdAt: boundary,
      deletionStartedAt: boundary,
    },
  ]);

  await db.transaction(async (tx) => {
    await tx.execute(sql`ALTER TABLE "label" DROP COLUMN "workspace_label_id"`);
    await tx.execute(sql.raw(migration));
    const rows = await tx.select().from(schema.labelTable);
    expect(
      Object.fromEntries(rows.map((row) => [row.id, row.workspaceLabelId])),
    ).toEqual({
      catalog: null,
      linked: "catalog",
      provider: null,
      "later-definition": null,
      predates: null,
      "wrong-workspace": null,
      deleting: null,
      during: "deleting",
      late: null,
    });
    expect(rows.find((row) => row.id === "linked")?.color).toBe("blue");

    // On a 2.53 upgrade, null links already distinguish provider-only rows.
    await tx.insert(schema.labelTable).values({
      ...defaults,
      id: "same-name-provider",
      taskId: late.id,
    });
    await tx.execute(sql.raw(migration));
    const provider = await tx.query.labelTable.findFirst({
      where: (label, { eq }) => eq(label.id, "same-name-provider"),
    });
    expect(provider?.workspaceLabelId).toBeNull();
  });
});

it("keeps imported labels through an upgrade and catalog deletion without removing remote labels", async () => {
  const { user, workspace } = await createWorkspaceMember({ role: "admin" });
  const workspaceId = workspace.id;
  const { project } = await createProjectFixture({ workspaceId });
  const tasks = await db
    .insert(schema.taskTable)
    .values(
      ["linked", "detached", "former"].map((id, index) => ({
        id,
        title: id,
        projectId: project.id,
        number: index + 1,
      })),
    )
    .returning();
  await db.insert(schema.integrationTable).values({
    id: "github",
    type: "github",
    projectId: project.id,
    config: "{}",
  });
  await db.insert(schema.externalLinkTable).values({
    integrationId: "github",
    taskId: "linked",
    resourceType: "issue",
    externalId: "42",
    url: "https://example.test/issues/42",
    // Outbound issues can receive unrelated labels through later webhooks.
    metadata: JSON.stringify({ createdFrom: "kaneo" }),
  });
  await db.insert(schema.detachedGithubIssueTable).values({
    taskId: "detached",
    repositoryId: "repo",
    issueNumber: "43",
  });
  await db.insert(schema.activityTable).values({
    taskId: "former",
    type: "comment",
    externalSource: "gitlab",
  });
  await db.insert(schema.labelTable).values({
    id: "catalog",
    name: "Bug",
    color: "#123456",
    workspaceId,
  });
  for (const task of tasks)
    await importIssueLabels(task.id, workspaceId, [
      { name: "Bug", color: "ff0000" },
    ]);

  await db.transaction(async (tx) => {
    await tx.execute(sql`ALTER TABLE "label" DROP COLUMN "workspace_label_id"`);
    await tx.execute(sql.raw(migration));
  });
  await deleteLabel("catalog", user.id, workspaceId);

  const labels = await db.query.labelTable.findMany();
  expect(labels.map((label) => label.taskId).sort()).toEqual([
    "detached",
    "former",
    "linked",
  ]);
  for (const label of labels)
    expect(label).toMatchObject({
      name: "Bug",
      color: "#123456",
      workspaceLabelId: null,
    });
  expect(remove).not.toHaveBeenCalled();
});
