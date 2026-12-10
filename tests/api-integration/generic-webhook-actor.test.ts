import { beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { genericWebhookPlugin } from "../../apps/api/src/plugins/generic-webhook";
import { postToGenericWebhook } from "../../apps/api/src/plugins/generic-webhook/client";
import {
  initializeEventSubscriptions,
  registerPlugin,
} from "../../apps/api/src/plugins/registry";
import createTask from "../../apps/api/src/task/controllers/create-task";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { addWorkspaceMember } from "./helpers/project-access/add-workspace-member";

vi.mock("../../apps/api/src/plugins/generic-webhook/client", () => ({
  postToGenericWebhook: vi.fn(),
}));

beforeAll(() => {
  registerPlugin(genericWebhookPlugin);
  initializeEventSubscriptions();
});
beforeEach(async () => {
  await resetTestDatabase();
  vi.mocked(postToGenericWebhook).mockClear();
});

it("sends the creator, not the assignee, as the task.created actor", async () => {
  const { workspace, user: creator } = await createWorkspaceMember({
    userName: "Creator",
  });
  const assignee = await addWorkspaceMember(workspace.id);
  const { project } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  await db.insert(schema.integrationTable).values({
    projectId: project.id,
    type: "generic-webhook",
    isActive: true,
    config: JSON.stringify({ webhookUrl: "https://example.com/hooks/kaneo" }),
  });

  await createTask({
    projectId: project.id,
    currentUserId: creator.id,
    userId: assignee.id,
    title: "Ship the release",
    status: "to-do",
  });

  await vi.waitFor(() => expect(postToGenericWebhook).toHaveBeenCalled(), {
    timeout: 5000,
  });
  expect(vi.mocked(postToGenericWebhook).mock.calls[0]?.[1]).toMatchObject({
    event: "task.created",
    actor: { id: creator.id, name: "Creator" },
  });
});
