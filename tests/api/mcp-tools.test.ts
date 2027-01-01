import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  type McpToolRegistrar,
  registerMcpTools,
  toMcpToolRegistrar,
} from "../../apps/api/src/mcp/tools";

type ToolCallback = Parameters<McpToolRegistrar["registerTool"]>[2];

function collectTools() {
  const tools = new Map<string, ToolCallback>();
  const server: Parameters<typeof toMcpToolRegistrar>[0] = {
    registerTool: (name, _config, callback) => {
      tools.set(name, callback);
    },
  };
  registerMcpTools(toMcpToolRegistrar(server), "http://api.test", "test-token");
  return tools;
}

const tools = collectTools();

function call(name: string, args: unknown = {}) {
  const tool = tools.get(name);
  if (!tool) throw new Error(`Tool ${name} is not registered`);
  return tool(args);
}

let apiFetch: ReturnType<typeof vi.fn>;

beforeEach(() => {
  apiFetch = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", apiFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function lastRequest() {
  const [input, init] = apiFetch.mock.calls.at(-1) as [
    RequestInfo | URL,
    RequestInit | undefined,
  ];
  return {
    url: String(input),
    method: init?.method ?? "GET",
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
    auth: new Headers(init?.headers).get("authorization"),
  };
}

describe("MCP tool catalog", () => {
  it("forwards attachment prepare and finalize calls with description placement", async () => {
    const file = {
      filename: "report.pdf",
      contentType: "application/pdf",
      size: 25,
    };
    const args = { taskId: "task 1", ...file, placement: "description" };

    const key = "task/description/embed/report.pdf";
    const uploadUrl = "https://storage.example/report.pdf?signature=temporary";
    const headers = { "Content-Type": file.contentType };
    const expiresAt = "2026-12-17T00:05:00.000Z";
    apiFetch.mockResolvedValueOnce(
      Response.json({ key, uploadUrl, headers, expiresAt }),
    );

    const prepare = await call("prepare_task_attachment_upload", args);
    expect(prepare.isError).toBe(false);
    expect(prepare.content[0]).toMatchObject({
      type: "text",
      text: JSON.stringify(
        { key, method: "PUT", url: uploadUrl, headers, expiresAt },
        null,
        2,
      ),
    });
    expect(lastRequest()).toEqual({
      url: "http://api.test/api/task/image-upload/task%201",
      method: "PUT",
      body: { ...file, surface: "description", embed: true },
      auth: "Bearer test-token",
    });

    const finalize = await call("finalize_task_attachment_upload", {
      ...args,
      key,
    });
    expect(finalize.isError).toBe(false);
    expect(lastRequest()).toEqual({
      url: "http://api.test/api/task-attachment/task%201",
      method: "POST",
      body: { ...file, key, placement: "description" },
      auth: "Bearer test-token",
    });
  });

  it.each([
    [
      "list_workspace_members",
      { workspaceId: "ws 1" },
      "workspace/ws%201/members",
    ],
    ["list_task_time_entries", { taskId: "t1" }, "time-entry/task/t1"],
  ] as const)("%s reads the expected resource", async (name, args, path) => {
    await call(name, args);

    expect(lastRequest()).toMatchObject({
      method: "GET",
      url: `http://api.test/api/${path}`,
      auth: "Bearer test-token",
    });
  });

  it("passes only the search filters that were supplied", async () => {
    await call("search", { q: "login bug" });
    expect(lastRequest().url).toBe("http://api.test/api/search?q=login+bug");

    await call("search", {
      q: "login bug",
      type: "tasks",
      projectId: "p1",
      limit: 5,
    });
    const url = new URL(lastRequest().url);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "login bug",
      type: "tasks",
      projectId: "p1",
      limit: "5",
    });
  });

  it("rejects a search limit above the API maximum", async () => {
    const result = await call("search", { q: "x", limit: 500 });

    expect(result.isError).toBe(true);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("duplicates an encoded task without requiring a replacement title", async () => {
    await call("duplicate_task", { taskId: "t 1" });

    expect(lastRequest()).toMatchObject({
      url: "http://api.test/api/task/duplicate/t%201",
      method: "POST",
      body: {},
    });
  });

  it("assigns and unassigns a task", async () => {
    await call("update_task_assignee", { taskId: "t1", userId: "u1" });
    expect(lastRequest()).toMatchObject({
      url: "http://api.test/api/task/assignee/t1",
      method: "PUT",
      body: { userId: "u1" },
    });

    await call("update_task_assignee", { taskId: "t1", userId: null });
    expect(lastRequest().body).toEqual({ userId: null });
  });

  it("rejects an empty assignee id rather than sending it", async () => {
    const result = await call("update_task_assignee", {
      taskId: "t1",
      userId: "",
    });

    expect(result.isError).toBe(true);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("sets and clears a due date", async () => {
    await call("update_task_due_date", {
      taskId: "t1",
      dueDate: "2026-09-01T10:00:00Z",
    });
    expect(lastRequest()).toMatchObject({
      url: "http://api.test/api/task/due-date/t1",
      method: "PUT",
      body: { dueDate: "2026-09-01T10:00:00Z" },
    });

    await call("update_task_due_date", { taskId: "t1" });
    expect(lastRequest().body).toEqual({});
  });

  it("rejects a due date that is not an ISO date or date-time", async () => {
    const result = await call("update_task_due_date", {
      taskId: "t1",
      dueDate: "next tuesday",
    });

    expect(result.isError).toBe(true);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("sets and stops a task's recurrence", async () => {
    await call("update_task_recurrence", {
      taskId: "t1",
      frequency: "weekly",
      interval: 2,
      weekdays: [1, 5],
      timeZone: "Europe/Madrid",
    });
    expect(lastRequest()).toMatchObject({
      url: "http://api.test/api/task/recurrence/t1",
      method: "PUT",
      body: {
        recurrence: {
          frequency: "weekly",
          interval: 2,
          weekdays: [1, 5],
          timeZone: "Europe/Madrid",
        },
      },
    });

    await call("update_task_recurrence", {
      taskId: "t1",
      frequency: "daily",
      timeZone: "Asia/Tokyo",
    });
    expect(lastRequest().body).toEqual({
      recurrence: { frequency: "daily", interval: 1, timeZone: "Asia/Tokyo" },
    });

    const requests = apiFetch.mock.calls.length;
    const missingZone = await call("update_task_recurrence", {
      taskId: "t1",
      frequency: "daily",
    });
    expect(missingZone.isError).toBe(true);
    expect(apiFetch.mock.calls.length).toBe(requests);

    await call("update_task_recurrence", { taskId: "t1" });
    expect(lastRequest().body).toEqual({ recurrence: null });
  });

  it("creates a running time entry when endTime is omitted", async () => {
    await call("create_time_entry", {
      taskId: "t1",
      startTime: "2026-08-10T09:00:00Z",
    });

    expect(lastRequest()).toMatchObject({
      url: "http://api.test/api/time-entry",
      method: "POST",
      body: { taskId: "t1", startTime: "2026-08-10T09:00:00Z" },
    });
    expect(lastRequest().body).not.toHaveProperty("endTime");
  });

  it("updates a time entry", async () => {
    await call("update_time_entry", {
      id: "te1",
      startTime: "2026-08-10T09:00:00Z",
      endTime: "2026-08-10T10:30:00Z",
      description: "pairing",
    });

    expect(lastRequest()).toMatchObject({
      url: "http://api.test/api/time-entry/te1",
      method: "PUT",
      body: {
        startTime: "2026-08-10T09:00:00Z",
        endTime: "2026-08-10T10:30:00Z",
        description: "pairing",
      },
    });
  });

  it("surfaces an API failure as a tool error", async () => {
    apiFetch.mockResolvedValueOnce(
      Response.json({ message: "Task not found" }, { status: 404 }),
    );

    const result = await call("delete_task", { taskId: "missing" });
    expect(lastRequest()).toMatchObject({
      url: "http://api.test/api/task/missing",
      method: "DELETE",
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringContaining("Task not found"),
      }),
    );
  });
});
