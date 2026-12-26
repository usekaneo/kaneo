import { schema } from "../../../apps/api/src/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./fixtures";

export const tangledTestConfig = {
  origin: "https://api.tangled.example",
  repositoryDid: "did:plc:repository",
  repositoryFullName: "did:plc:owner/repo",
  repositoryUrl: "https://tangled.example/owner/repo",
  branchPattern: "{slug}-{number}",
  webhookSecret: "webhook-test-secret",
  active: true,
};

export async function createTangledFixture() {
  const member = await createWorkspaceMember({ role: "admin" });
  const { project } = await createProjectFixture({
    workspaceId: member.workspace.id,
    slug: "KAN",
  });
  const integration = await insertFixture(schema.integrationTable, {
    projectId: project.id,
    type: "tangled",
    isActive: true,
    config: JSON.stringify(tangledTestConfig),
  });
  const task = await insertFixture(schema.taskTable, {
    projectId: project.id,
    number: 12,
    title: "Linked task",
    status: "done",
  });
  return { ...member, project, integration: integration!, task: task! };
}
