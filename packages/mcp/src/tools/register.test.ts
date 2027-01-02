import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { registerTools, type ToolRegistrar } from "./register.js";

describe("registerTools", () => {
  type Handler = Parameters<ToolRegistrar["registerTool"]>[2];
  const tools = new Map<string, Handler>();
  const readOnly = new Set<string>();
  const client = { usingApiKey: false, json: vi.fn() };
  registerTools(
    {
      registerTool(name, config, handler) {
        tools.set(name, handler);
        if (config.annotations?.readOnlyHint) readOnly.add(name);
      },
    },
    { client },
  );

  beforeEach(() => {
    client.usingApiKey = false;
    client.json.mockReset().mockResolvedValue({});
  });

  it("sets the read-only hint only on tools that read data", () => {
    expect(readOnly).toEqual(
      new Set([
        "whoami",
        "list_workspaces",
        "list_projects",
        "get_project",
        "list_tasks",
        "get_task",
        "get_task_by_ticket_id",
        "list_task_comments",
        "list_task_attachments",
        "get_task_attachment_download_url",
        "list_workspace_labels",
        "get_task_relations",
        "list_workspace_members",
        "search",
        "list_project_columns",
        "list_project_custom_fields",
        "get_task_custom_field_values",
        "list_task_time_entries",
        "get_time_entry",
        "list_task_activity",
        "list_notifications",
      ]),
    );
  });

  const user = { id: "user-1", name: "Mohiuddin", email: "user@example.com" };

  it("uses the API-key endpoint and filters private fields for whoami", async () => {
    client.usingApiKey = true;
    const profile = { ...user, role: "user" };
    client.json.mockResolvedValue({
      ...profile,
      token: "unexpected-user-secret",
    });

    const result = await tools.get("whoami")?.({});

    expect(client.json).toHaveBeenCalledExactlyOnceWith("/api/user/me", {
      method: "GET",
    });
    expect(result).toEqual({
      content: [{ type: "text", text: JSON.stringify(profile, null, 2) }],
      isError: false,
    });
  });

  it.each([{}, { role: null }])(
    "returns only safe fields for a session user with %j",
    async (fields) => {
      const profile = { ...user, ...fields };
      client.json.mockResolvedValue({
        user: { ...profile, token: "unexpected-user-secret" },
        session: { token: "live-session-secret", ipAddress: "192.0.2.1" },
        token: "unexpected-response-secret",
      });

      const result = await tools.get("whoami")?.({});

      expect(client.json).toHaveBeenCalledExactlyOnceWith(
        "/api/auth/get-session",
        { method: "GET" },
      );
      expect(result).toEqual({
        content: [{ type: "text", text: JSON.stringify(profile, null, 2) }],
        isError: false,
      });
    },
  );

  it("returns null for whoami when there is no session", async () => {
    client.json.mockResolvedValue(null);

    const result = await tools.get("whoami")?.({});

    expect(result).toEqual({
      content: [{ type: "text", text: "null" }],
      isError: false,
    });
  });

  it("requires a timestamp for list_tasks filters and passes through legacy arrays", async () => {
    const list = tools.get("list_tasks");
    const tasks = [{ id: "task-1" }];
    client.json.mockResolvedValue(tasks);

    const invalid = await list?.({
      projectId: "project 1",
      dueBefore: "2026-04-04",
    });
    expect(invalid?.isError).toBe(true);
    const result = await list?.({
      projectId: "project 1",
      status: "open",
      page: 2,
      relatedPage: 3,
      sortOrder: "desc",
      dueBefore: "2026-04-04T00:00:00Z",
    });

    expect(client.json).toHaveBeenCalledExactlyOnceWith(
      "/api/task/tasks/project%201?status=open&page=2&relatedPage=3&sortOrder=desc&dueBefore=2026-04-04T00%3A00%3A00Z",
      { method: "GET" },
    );
    expect(result).toEqual({
      content: [{ type: "text", text: JSON.stringify(tasks, null, 2) }],
      isError: false,
    });
  });

  it("looks up a ticket globally or within a workspace or project", async () => {
    const tool = tools.get("get_task_by_ticket_id");
    await tool?.({ ticketId: "KAN-12" });
    await tool?.({ ticketId: "KAN-12", workspaceId: "workspace 1" });
    await tool?.({ ticketId: "KAN-12", projectId: "project 1" });

    expect(client.json).toHaveBeenNthCalledWith(
      1,
      "/api/task/by-ticket-id/KAN-12",
      { method: "GET" },
    );
    expect(client.json).toHaveBeenNthCalledWith(
      2,
      "/api/task/by-ticket-id/KAN-12?workspaceId=workspace+1",
      { method: "GET" },
    );
    expect(client.json).toHaveBeenNthCalledWith(
      3,
      "/api/task/by-ticket-id/KAN-12?projectId=project+1",
      { method: "GET" },
    );
  });

  it("passes a calendar day and zone through both due-date tools", async () => {
    const due = { dueDate: "2026-03-08", dueDateTimeZone: "America/New_York" };
    await tools.get("create_task")?.({
      projectId: "project-1",
      title: "Test",
      description: "",
      priority: "low",
      status: "open",
      ...due,
    });
    await tools.get("update_task_due_date")?.({ taskId: "task-1", ...due });
    expect(
      client.json.mock.calls.map(([path, init]) => [
        path,
        init.method,
        JSON.parse(init.body),
      ]),
    ).toMatchObject([
      ["/api/task/project-1", "POST", due],
      ["/api/task/due-date/task-1", "PUT", due],
    ]);

    const invalid = await tools.get("update_task_due_date")?.({
      taskId: "task-1",
      dueDateTimeZone: "UTC",
    });
    expect(invalid?.isError).toBe(true);
    expect(client.json).toHaveBeenCalledTimes(2);
  });

  const task = {
    title: "Draft spec",
    description: "Write docs",
    userId: "assignee-1",
    status: "open",
    priority: "medium",
    projectId: "project-1",
    position: 4,
  };
  const existing = {
    ...task,
    dueDate: "2026-04-05T17:00:00Z",
    dueDateTimeZone: "Asia/Bangkok",
  };
  const date = { dueDate: "2026-04-09", dueDateTimeZone: "Europe/Berlin" };
  const instant = { dueDate: "2026-04-09T15:15:00Z" };

  it.each([
    [{ status: "done" }, { ...existing, status: "done" }],
    [{ dueDate: null }, task],
    [instant, { ...task, ...instant }],
    [date, { ...task, ...date }],
  ])("sends a full update_task body for %j", async (patch, expected) => {
    client.json.mockResolvedValueOnce(existing);
    const result = await tools.get("update_task")?.({
      taskId: "task-1",
      ...patch,
    });

    expect(client.json).toHaveBeenNthCalledWith(1, "/api/task/task-1", {
      method: "GET",
    });
    const [path, init] = client.json.mock.calls[1] ?? [];
    expect(path).toBe("/api/task/task-1");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual(expected);
    expect(result?.isError).toBe(false);
  });

  it("fetches the current project and sends a full body for update_project", async () => {
    client.json.mockResolvedValueOnce({ name: "Roadmap", slug: "roadmap" });

    const result = await tools.get("update_project")?.({
      id: "project-1",
      name: "Roadmap v2",
    });

    expect(client.json).toHaveBeenNthCalledWith(1, "/api/project/project-1", {
      method: "GET",
    });
    const [path, init] = client.json.mock.calls[1] ?? [];
    expect(path).toBe("/api/project/project-1");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({
      name: "Roadmap v2",
      icon: "Layout",
      slug: "roadmap",
      description: "",
      isPublic: false,
    });
    expect(result?.isError).toBe(false);
  });

  it("returns an MCP error result when the client request fails", async () => {
    client.json.mockRejectedValue(new Error("boom"));

    const result = await tools.get("whoami")?.({});

    expect(result).toEqual({
      content: [
        {
          type: "text",
          text: JSON.stringify({ error: "boom" }, null, 2),
        },
      ],
      isError: true,
    });
  });

  it("rejects a non-hex label color before calling the API", async () => {
    const result = await tools.get("create_label")?.({
      name: "Bug",
      color: "red",
      workspaceId: "workspace-1",
    });
    expect(result?.isError).toBe(true);
    expect(client.json).not.toHaveBeenCalled();
  });

  it("lists a project's custom field definitions", async () => {
    await tools.get("list_project_custom_fields")?.({ projectId: "project 1" });

    expect(client.json).toHaveBeenCalledWith(
      "/api/custom-field/project/project%201",
    );
  });

  const field = { projectId: "project-1", name: "Triage" };

  it("creates a dropdown custom field with options", async () => {
    const input = {
      ...field,
      type: "dropdown",
      required: true,
      options: ["needs-triage", "ready"],
      defaultValue: "needs-triage",
    };
    const result = await tools.get("create_project_custom_field")?.(input);

    expect(client.json).toHaveBeenCalledExactlyOnceWith("/api/custom-field", {
      method: "POST",
      body: JSON.stringify(input),
    });
    expect(result?.isError).toBe(false);
  });

  it.each([
    ["multiselect", ["API", "Web"], '["API","Web"]'],
    ["number", 3, "3"],
    ["boolean", false, "false"],
  ])(
    "encodes a %s default when creating a custom field",
    async (type, defaultValue, encoded) => {
      await tools.get("create_project_custom_field")?.({
        ...field,
        type,
        defaultValue,
      });

      const init = client.json.mock.calls[0]?.[1];
      expect(JSON.parse(init.body)).toEqual({
        ...field,
        type,
        defaultValue: encoded,
      });
    },
  );

  it.each([
    { ...field, type: "select" },
    { ...field, name: " ", type: "text" },
    { name: "Triage", type: "text" },
  ])("rejects the invalid custom field %j", async (input) => {
    const result = await tools.get("create_project_custom_field")?.(input);

    expect(result?.isError).toBe(true);
    expect(client.json).not.toHaveBeenCalled();
  });

  it.each([
    [{ name: "Status" }, { name: "Status" }],
    [{ required: false }, { required: false }],
    [{ options: ["ready", "done"] }, { options: ["ready", "done"] }],
    [{ hiddenOptions: [] }, { hiddenOptions: [] }],
    [{ defaultValue: null }, { defaultValue: "" }],
    [{ defaultValue: ["ready"] }, { defaultValue: '["ready"]' }],
  ])("updates a custom field with only %j", async (changes, body) => {
    await tools.get("update_project_custom_field")?.({
      fieldId: "field 1",
      ...changes,
    });

    expect(client.json).toHaveBeenCalledExactlyOnceWith(
      "/api/custom-field/field%201",
      { method: "PUT", body: JSON.stringify(body) },
    );
  });

  it("reorders a project's custom fields", async () => {
    await tools.get("reorder_project_custom_fields")?.({
      projectId: "project 1",
      fieldIds: ["field-2", "field-1"],
    });

    expect(client.json).toHaveBeenCalledExactlyOnceWith(
      "/api/custom-field/reorder/project%201",
      {
        method: "PUT",
        body: JSON.stringify({
          fields: [
            { id: "field-2", position: 0 },
            { id: "field-1", position: 1 },
          ],
        }),
      },
    );
  });

  it("deletes a custom field", async () => {
    await tools.get("delete_project_custom_field")?.({ fieldId: "field 1" });

    expect(client.json).toHaveBeenCalledExactlyOnceWith(
      "/api/custom-field/field%201",
      { method: "DELETE" },
    );
  });

  it("returns the API's reason when it refuses a custom field change", async () => {
    client.json.mockRejectedValue(new Error("option still in use"));

    const result = await tools.get("update_project_custom_field")?.({
      fieldId: "field-1",
      options: ["done"],
    });

    expect(result).toEqual({
      content: [
        {
          type: "text",
          text: JSON.stringify({ error: "option still in use" }, null, 2),
        },
      ],
      isError: true,
    });
  });

  it("reads a task's custom field values", async () => {
    await tools.get("get_task_custom_field_values")?.({ taskId: "task 1" });

    expect(client.json).toHaveBeenCalledWith("/api/custom-field/task/task%201");
  });

  it.each([
    [["Frontend", "API"], '["Frontend","API"]'],
    [[], ""],
    [3.5, "3.5"],
    [false, "false"],
    ["2026-10-17", "2026-10-17"],
    [null, ""],
  ])("sets custom field value %j as %j", async (value, encoded) => {
    const result = await tools.get("set_task_custom_field_value")?.({
      taskId: "task-1",
      fieldId: "field-1",
      value,
    });

    expect(client.json).toHaveBeenCalledWith("/api/custom-field/value", {
      method: "PUT",
      body: JSON.stringify({
        taskId: "task-1",
        fieldId: "field-1",
        value: encoded,
      }),
    });
    expect(result?.isError).toBe(false);
  });

  it("rejects a custom field value that is missing or an object", async () => {
    const tool = tools.get("set_task_custom_field_value");
    const missing = await tool?.({ taskId: "task-1", fieldId: "f" });
    const object = await tool?.({
      taskId: "task-1",
      fieldId: "f",
      value: { option: "a" },
    });

    expect(missing?.isError).toBe(true);
    expect(object?.isError).toBe(true);
    expect(client.json).not.toHaveBeenCalled();
  });

  it("only sends supported task relations to the API", async () => {
    const create = tools.get("create_task_relation");
    const link = { sourceTaskId: "task-1", targetTaskId: "task-2" };

    const invalid = await create?.({ ...link, relationType: "duplicate" });
    expect(invalid?.isError).toBe(true);
    const result = await create?.({ ...link, relationType: "blocks" });
    expect(result?.isError).toBe(false);
    expect(client.json).toHaveBeenCalledExactlyOnceWith("/api/task-relation", {
      method: "POST",
      body: JSON.stringify({ ...link, relationType: "blocks" }),
    });
  });

  it("gets task relations by task id", async () => {
    await tools.get("get_task_relations")?.({ taskId: "task 1" });

    expect(client.json).toHaveBeenCalledWith("/api/task-relation/task%201", {
      method: "GET",
    });
  });

  it("deletes a task relation by id", async () => {
    await tools.get("delete_task_relation")?.({ id: "rel-1" });

    expect(client.json).toHaveBeenCalledWith("/api/task-relation/rel-1", {
      method: "DELETE",
    });
  });

  it("deletes a task-associated label without an obsolete preflight", async () => {
    client.json.mockResolvedValue({ id: "label-1" });
    const result = await tools.get("delete_label")?.({ id: "label-1" });
    expect(client.json).toHaveBeenCalledExactlyOnceWith("/api/label/label-1", {
      method: "DELETE",
      signal: expect.any(AbortSignal),
    });
    expect(result?.isError).toBe(false);
  });

  it("resumes workspace label deletion until the API completes it", async () => {
    client.json
      .mockResolvedValueOnce({
        id: "label-1",
        taskId: null,
        pendingDeletion: true,
      })
      .mockResolvedValueOnce({ id: "label-1", taskId: null });
    const result = await tools.get("delete_label")?.({ id: "label-1" });
    expect(result?.isError).toBe(false);
    expect(client.json).toHaveBeenCalledTimes(2);
    expect(client.json).toHaveBeenNthCalledWith(2, "/api/label/label-1", {
      method: "DELETE",
      signal: expect.any(AbortSignal),
    });
  });

  it("returns saved progress when the overall deletion deadline expires", async () => {
    const controller = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(controller.signal);
    const progress = { id: "large", pendingDeletion: true };
    client.json
      .mockResolvedValueOnce(progress)
      .mockImplementationOnce(async () => {
        controller.abort();
        throw new DOMException("Timed out", "TimeoutError");
      });
    try {
      const result = await tools.get("delete_label")?.({ id: "large" });
      expect(timeout).toHaveBeenCalledWith(10_000);
      expect(result?.isError).toBe(false);
      expect(client.json).toHaveBeenCalledTimes(2);
      expect(client.json).toHaveBeenLastCalledWith("/api/label/large", {
        method: "DELETE",
        signal: controller.signal,
      });
      expect(result?.content).toEqual([
        expect.objectContaining({
          text: expect.stringContaining('"pendingDeletion": true'),
        }),
      ]);
    } finally {
      timeout.mockRestore();
    }
  });

  it("returns resumable progress when a cascade exceeds one tool call", async () => {
    client.json.mockResolvedValue({ pendingDeletion: true });
    const result = await tools.get("delete_label")?.({ id: "large" });
    expect(result?.isError).toBe(false);
    expect(client.json).toHaveBeenCalledTimes(100);
    expect(result?.content).toEqual([
      expect.objectContaining({
        text: expect.stringContaining('"pendingDeletion": true'),
      }),
    ]);
  });
});
