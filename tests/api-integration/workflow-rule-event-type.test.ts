import { beforeEach, expect, it } from "vite-plus/test";
import db from "../../apps/api/src/database";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { projectAccessApi } from "./helpers/project-access/project-access-api";

beforeEach(resetTestDatabase);

it("rejects a provider event name but accepts the Kaneo event type", async () => {
  const owner = await createWorkspaceMember({ role: "owner" });
  const { project, columns } = await createProjectFixture({
    workspaceId: owner.workspace.id,
  });
  mockAuthenticatedSession(owner.user);
  const api = projectAccessApi();
  const putRule = (eventType: string) =>
    api(`/workflow-rule/${project.id}`, {
      method: "PUT",
      body: {
        integrationType: "github",
        eventType,
        columnId: columns.inProgress.id,
      },
    });

  expect((await putRule("pull_request.opened")).status).toBe(400);
  expect(await db.query.workflowRuleTable.findMany()).toEqual([]);

  const response = await putRule("pr_opened");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ eventType: "pr_opened" });
});
