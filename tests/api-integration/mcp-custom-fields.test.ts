import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import {
  type McpToolRegistrar,
  registerMcpTools,
} from "../../apps/api/src/mcp/tools";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
  insertFixture,
} from "./helpers/fixtures";

async function setup(role: string) {
  const { user, workspace } = await createWorkspaceMember({ role });
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const task = await insertFixture(schema.taskTable, {
    projectId: project.id,
    title: "Test task",
  });
  mockAuthenticatedSession(user);

  const { app } = createApp();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) =>
    app.request(new Request(input, init)),
  );

  const tools = new Map<
    string,
    Parameters<McpToolRegistrar["registerTool"]>[2]
  >();
  registerMcpTools(
    { registerTool: (name, _config, callback) => tools.set(name, callback) },
    "http://api.test",
    "test-token",
  );

  async function call(name: string, args: Record<string, unknown>) {
    const result = await tools.get(name)!(args);
    const content = result.content[0];
    if (content?.type !== "text") throw new Error("Expected a text result");
    return { isError: result.isError, text: content.text };
  }
  async function callJson(name: string, args: Record<string, unknown>) {
    const { isError, text } = await call(name, args);
    expect(isError, text).toBe(false);
    return JSON.parse(text);
  }

  return { projectId: project.id, taskId: task.id, call, callJson };
}

const triage = {
  name: "Triage",
  type: "dropdown",
  options: ["needs-triage", "ready", "wontfix"],
};

describe("custom fields managed through MCP", () => {
  beforeEach(resetTestDatabase);
  afterEach(() => vi.restoreAllMocks());

  it("creates a dropdown field that tasks can use", async () => {
    const { projectId, taskId, callJson } = await setup("admin");

    const field = await callJson("create_project_custom_field", {
      projectId,
      ...triage,
    });
    expect(
      await callJson("list_project_custom_fields", { projectId }),
    ).toMatchObject([{ id: field.id, ...triage, required: false }]);

    await callJson("set_task_custom_field_value", {
      taskId,
      fieldId: field.id,
      value: "ready",
    });
    expect(
      await callJson("get_task_custom_field_values", { taskId }),
    ).toMatchObject([{ fieldId: field.id, value: "ready" }]);
  });

  it("updates, reorders and deletes fields", async () => {
    const { projectId, callJson } = await setup("admin");
    const first = await callJson("create_project_custom_field", {
      projectId,
      ...triage,
    });
    const second = await callJson("create_project_custom_field", {
      projectId,
      name: "Areas",
      type: "multiselect",
      options: ["API", "Web"],
      defaultValue: ["API", "Web"],
    });

    const updated = await callJson("update_project_custom_field", {
      fieldId: first.id,
      name: "Status",
      required: true,
      defaultValue: "ready",
    });
    expect(updated).toMatchObject({
      name: "Status",
      required: true,
      defaultValue: "ready",
      options: triage.options,
    });

    const reordered = await callJson("reorder_project_custom_fields", {
      projectId,
      fieldIds: [second.id, first.id],
    });
    expect(reordered.map(({ id }: { id: string }) => id)).toEqual([
      second.id,
      first.id,
    ]);

    await callJson("delete_project_custom_field", { fieldId: second.id });
    expect(
      await callJson("list_project_custom_fields", { projectId }),
    ).toMatchObject([{ id: first.id }]);
  });

  it("returns the API's reason for an invalid change, and hides a used option", async () => {
    const { projectId, taskId, call, callJson } = await setup("admin");

    const missingDefault = await call("create_project_custom_field", {
      projectId,
      ...triage,
      required: true,
    });
    expect(missingDefault.isError).toBe(true);
    expect(missingDefault.text).toContain(
      "Required fields must have a default value",
    );

    const field = await callJson("create_project_custom_field", {
      projectId,
      ...triage,
    });
    await callJson("set_task_custom_field_value", {
      taskId,
      fieldId: field.id,
      value: "ready",
    });
    const usedOption = await call("update_project_custom_field", {
      fieldId: field.id,
      options: ["needs-triage", "wontfix"],
    });
    expect(usedOption.isError).toBe(true);
    expect(usedOption.text).toContain("ready");

    const hidden = await callJson("update_project_custom_field", {
      fieldId: field.id,
      hiddenOptions: ["ready"],
    });
    expect(hidden.hiddenOptions).toEqual(["ready"]);
  });

  it("refuses a member who can't update the project", async () => {
    const { projectId, call, callJson } = await setup("viewer");

    const result = await call("create_project_custom_field", {
      projectId,
      ...triage,
    });

    expect(result.isError).toBe(true);
    expect(await callJson("list_project_custom_fields", { projectId })).toEqual(
      [],
    );
  });
});
