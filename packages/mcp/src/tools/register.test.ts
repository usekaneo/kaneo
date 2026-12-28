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

  it("stages, uploads, and finalizes a file for attach_file_to_task", async () => {
    client.json
      .mockResolvedValueOnce({
        key: "kaneo/shot.png",
        uploadUrl: "https://storage.example/put?sig=1",
        headers: { "content-type": "image/png" },
      })
      .mockResolvedValueOnce({
        id: "asset-1",
        url: "https://kaneo.example/api/asset/asset-1",
      });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const fileBytes = Buffer.from("fake png bytes");
      const result = await tools.get("attach_file_to_task")?.({
        taskId: "task-1",
        filename: "shot.png",
        contentType: "image/png",
        contentBase64: fileBytes.toString("base64"),
      });

      expect(result?.isError).toBe(false);
      expect(client.json).toHaveBeenNthCalledWith(
        1,
        "/api/task/image-upload/task-1",
        {
          method: "PUT",
          body: JSON.stringify({
            filename: "shot.png",
            contentType: "image/png",
            size: fileBytes.length,
            surface: "description",
          }),
        },
      );
      const [uploadUrl, uploadInit] = fetchMock.mock.calls[0] ?? [];
      expect(uploadUrl).toBe("https://storage.example/put?sig=1");
      expect(uploadInit).toEqual(
        expect.objectContaining({
          method: "PUT",
          body: expect.any(Uint8Array),
          headers: expect.any(Headers),
          signal: expect.any(AbortSignal),
        }),
      );
      expect(Buffer.from(uploadInit.body).toString()).toBe("fake png bytes");
      expect(client.json).toHaveBeenNthCalledWith(
        2,
        "/api/task/image-upload/task-1/finalize",
        {
          method: "POST",
          body: JSON.stringify({
            key: "kaneo/shot.png",
            filename: "shot.png",
            contentType: "image/png",
            size: fileBytes.length,
            surface: "description",
          }),
        },
      );
      const payload = JSON.parse(result?.content[0]?.text ?? "{}");
      expect(payload).toMatchObject({
        assetId: "asset-1",
        url: "https://kaneo.example/api/asset/asset-1",
        kind: "image",
        surface: "description",
        markdown: "![shot.png](https://kaneo.example/api/asset/asset-1)",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("normalizes parameterized image content types before uploading", async () => {
    client.json
      .mockResolvedValueOnce({
        key: "kaneo/shot.png",
        uploadUrl: "https://storage.example/put?sig=1",
        headers: {},
      })
      .mockResolvedValueOnce({
        id: "asset-1",
        url: "https://kaneo.example/api/asset/asset-1",
      });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const fileBytes = Buffer.from("fake png bytes");
      const result = await tools.get("attach_file_to_task")?.({
        taskId: "task-1",
        filename: "shot.png",
        contentType: "IMAGE/PNG; charset=utf-8",
        contentBase64: fileBytes.toString("base64"),
      });

      expect(result?.isError).toBe(false);
      const expectedBody = {
        filename: "shot.png",
        contentType: "image/png",
        size: fileBytes.length,
        surface: "description",
      };
      expect(client.json).toHaveBeenNthCalledWith(
        1,
        "/api/task/image-upload/task-1",
        { method: "PUT", body: JSON.stringify(expectedBody) },
      );
      expect(client.json).toHaveBeenNthCalledWith(
        2,
        "/api/task/image-upload/task-1/finalize",
        {
          method: "POST",
          body: JSON.stringify({ key: "kaneo/shot.png", ...expectedBody }),
        },
      );
      const uploadHeaders = fetchMock.mock.calls[0]?.[1]?.headers;
      expect(uploadHeaders?.get("content-type")).toBe("image/png");
      const payload = JSON.parse(result?.content[0]?.text ?? "{}");
      expect(payload).toMatchObject({
        contentType: "image/png",
        kind: "image",
        markdown: "![shot.png](https://kaneo.example/api/asset/asset-1)",
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("surfaces object storage upload failures from attach_file_to_task", async () => {
    client.json.mockResolvedValueOnce({
      key: "kaneo/shot.png",
      uploadUrl: "https://storage.example/put?sig=1",
      headers: {},
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 403 })),
    );
    try {
      const result = await tools.get("attach_file_to_task")?.({
        taskId: "task-1",
        filename: "shot.png",
        contentType: "image/png",
        contentBase64: Buffer.from("fake png bytes").toString("base64"),
      });

      expect(result?.isError).toBe(true);
      expect(result?.content[0]?.text).toContain("status 403");
      expect(client.json).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects invalid base64 without calling the API", async () => {
    const result = await tools.get("attach_file_to_task")?.({
      taskId: "task-1",
      filename: "shot.png",
      contentType: "image/png",
      contentBase64: "!!!",
    });

    expect(result?.isError).toBe(true);
    expect(result?.content[0]?.text).toContain("not valid base64");
    expect(client.json).not.toHaveBeenCalled();
  });

  it("rejects malformed base64 with a valid decodable prefix", async () => {
    const result = await tools.get("attach_file_to_task")?.({
      taskId: "task-1",
      filename: "shot.png",
      contentType: "image/png",
      contentBase64: `${Buffer.from("valid bytes").toString("base64")}***`,
    });

    expect(result?.isError).toBe(true);
    expect(result?.content[0]?.text).toContain("not valid base64");
    expect(client.json).not.toHaveBeenCalled();
  });

  it("returns link markdown for non-image attachments", async () => {
    client.json
      .mockResolvedValueOnce({
        key: "kaneo/logs.zip",
        uploadUrl: "https://storage.example/put?sig=2",
        headers: {},
      })
      .mockResolvedValueOnce({
        id: "asset-2",
        url: "https://kaneo.example/api/asset/asset-2",
      });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 200 })),
    );
    try {
      const fileBytes = Buffer.from("fake zip bytes");
      const result = await tools.get("attach_file_to_task")?.({
        taskId: "task-1",
        filename: "logs.zip",
        contentType: "application/zip",
        contentBase64: fileBytes.toString("base64"),
        surface: "comment",
      });

      expect(result?.isError).toBe(false);
      expect(client.json).toHaveBeenNthCalledWith(
        1,
        "/api/task/image-upload/task-1",
        {
          method: "PUT",
          body: JSON.stringify({
            filename: "logs.zip",
            contentType: "application/zip",
            size: fileBytes.length,
            surface: "comment",
          }),
        },
      );
      const payload = JSON.parse(result?.content[0]?.text ?? "{}");
      expect(payload.kind).toBe("attachment");
      expect(payload.surface).toBe("comment");
      expect(payload.markdown).toBe(
        "[logs.zip](https://kaneo.example/api/asset/asset-2)",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("escapes markdown delimiters in attachment filenames", async () => {
    client.json
      .mockResolvedValueOnce({
        key: "kaneo/shot.png",
        uploadUrl: "https://storage.example/put?sig=3",
        headers: {},
      })
      .mockResolvedValueOnce({
        id: "asset-3",
        url: "https://kaneo.example/api/asset/asset-3",
      });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 200 })),
    );
    try {
      const result = await tools.get("attach_file_to_task")?.({
        taskId: "task-1",
        filename: "x](https://attacker.example/track) ![x.png",
        contentType: "image/png",
        contentBase64: Buffer.from("bytes").toString("base64"),
      });

      expect(result?.isError).toBe(false);
      const payload = JSON.parse(result?.content[0]?.text ?? "{}");
      expect(payload.markdown).toBe(
        "![x\\](https://attacker.example/track) !\\[x.png](https://kaneo.example/api/asset/asset-3)",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lets the API enforce the configured upload size limit", async () => {
    client.json
      .mockResolvedValueOnce({
        key: "kaneo/large.bin",
        uploadUrl: "https://storage.example/put?sig=4",
        headers: {},
      })
      .mockResolvedValueOnce({
        id: "asset-4",
        url: "https://kaneo.example/api/asset/asset-4",
      });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 200 })),
    );
    try {
      const fileBytes = Buffer.alloc(10 * 1024 * 1024 + 1, 1);
      const result = await tools.get("attach_file_to_task")?.({
        taskId: "task-1",
        filename: "large.bin",
        contentType: "application/octet-stream",
        contentBase64: fileBytes.toString("base64"),
      });

      expect(result?.isError).toBe(false);
      expect(client.json).toHaveBeenNthCalledWith(
        1,
        "/api/task/image-upload/task-1",
        {
          method: "PUT",
          body: JSON.stringify({
            filename: "large.bin",
            contentType: "application/octet-stream",
            size: fileBytes.length,
            surface: "description",
          }),
        },
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
