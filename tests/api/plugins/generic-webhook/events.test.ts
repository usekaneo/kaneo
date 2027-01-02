import { inspect } from "node:util";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { postToGenericWebhook } from "../../../../apps/api/src/plugins/generic-webhook/client";
import {
  handleTaskDeleted,
  handleTaskUnassigned,
} from "../../../../apps/api/src/plugins/generic-webhook/events";

const selectMock = vi.hoisted(() => vi.fn());

vi.mock("../../../../apps/api/src/plugins/generic-webhook/client", () => ({
  postToGenericWebhook: vi.fn(),
}));

vi.mock("../../../../apps/api/src/database", () => ({
  default: {
    select: selectMock,
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  },
}));

function selectChain(rows: unknown[]) {
  return {
    from: () => ({
      where: () => ({
        limit: () => Promise.resolve(rows),
      }),
    }),
  };
}

function mockProjectAndActor() {
  selectMock
    .mockReturnValueOnce(
      selectChain([
        { id: "project-1", name: "Roadmap", workspaceId: "workspace-1" },
      ]),
    )
    .mockReturnValueOnce(selectChain([{ id: "user-1", name: "Andrej" }]));
}

const context = {
  integrationId: "integration-1",
  projectId: "project-1",
  config: {
    webhookUrl: "https://example.com/hooks/kaneo",
  },
};

const enabledContext = {
  ...context,
  config: {
    ...context.config,
    events: { taskDeleted: true },
  },
};

const deletedEvent = {
  taskId: "task-1",
  projectId: "project-1",
  userId: "user-1",
  title: "Ship the release",
};

describe("generic webhook event handlers", () => {
  afterEach(() => vi.restoreAllMocks());
  beforeEach(() => {
    vi.mocked(postToGenericWebhook).mockClear();
    selectMock.mockReset();
  });

  it("does not post task.unassigned when taskUnassigned is disabled", async () => {
    await handleTaskUnassigned(deletedEvent, context);
    expect(postToGenericWebhook).not.toHaveBeenCalled();
  });

  it("names everyone who was unassigned", async () => {
    const chain = {
      from: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      limit: async () => [{ id: "task-1", title: "Ship the release" }],
    };
    selectMock.mockReturnValue(chain);
    await handleTaskUnassigned(
      {
        ...deletedEvent,
        oldAssigneeIds: ["user-2", "user-3"],
        newAssigneeIds: [],
      },
      {
        ...context,
        config: { ...context.config, events: { taskUnassigned: true } },
      },
    );

    const [, payload] = vi.mocked(postToGenericWebhook).mock.calls[0] ?? [];
    expect(payload).toMatchObject({
      event: "task.unassigned",
      data: { oldAssigneeIds: ["user-2", "user-3"], newAssigneeIds: [] },
    });
  });

  it("does not post task.deleted when taskDeleted is disabled", async () => {
    await handleTaskDeleted(deletedEvent, context);

    expect(postToGenericWebhook).not.toHaveBeenCalled();
  });

  it("posts a project-scoped task.deleted envelope when enabled", async () => {
    mockProjectAndActor();
    await handleTaskDeleted(deletedEvent, enabledContext);

    expect(postToGenericWebhook).toHaveBeenCalledTimes(1);
    const [url, payload] = vi.mocked(postToGenericWebhook).mock.calls[0] ?? [];
    expect(url).toBe("https://example.com/hooks/kaneo");
    expect(payload).toMatchObject({
      event: "task.deleted",
      integration: { type: "generic-webhook" },
      project: { id: "project-1", name: "Roadmap", workspaceId: "workspace-1" },
      task: { id: "task-1", title: "Ship the release" },
      actor: { id: "user-1", name: "Andrej" },
      data: {},
    });
  });

  it("does not log a credential-bearing URL or unknown transport error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const secretUrl =
      "https://example.com/hooks/private-token?key=secret-value";
    mockProjectAndActor();
    vi.mocked(postToGenericWebhook).mockRejectedValueOnce(new Error(secretUrl));
    await handleTaskDeleted(deletedEvent, {
      ...enabledContext,
      config: { ...enabledContext.config, webhookUrl: secretUrl },
    });
    expect(log).toHaveBeenCalled();
    const output = inspect(log.mock.calls, { depth: null });
    expect(output).not.toMatch(/private-token|secret-value/);
    expect(output).toContain("Outbound request failed");
  });

  it("skips task.deleted when the project row no longer exists", async () => {
    selectMock.mockReturnValueOnce(selectChain([]));

    await handleTaskDeleted(deletedEvent, enabledContext);

    expect(postToGenericWebhook).not.toHaveBeenCalled();
  });
});
