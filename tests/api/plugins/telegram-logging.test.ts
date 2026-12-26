import { inspect } from "node:util";
import { parseTelegramIntegrationConfig } from "../../../apps/api/src/telegram-integration/controllers/telegram-controller";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { telegramPlugin } from "../../../apps/api/src/plugins/telegram";

const m = vi.hoisted(() => ({ select: vi.fn(), send: vi.fn() }));
vi.mock("../../../apps/api/src/database", () => ({
  default: { select: m.select },
}));
vi.mock("../../../apps/api/src/plugins/telegram/client", () => ({
  postToTelegram: m.send,
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const event = {
  taskId: "task",
  projectId: "project",
  userId: "user",
  title: "Task",
  description: null,
  priority: null,
  status: "to-do",
  number: 1,
};
const token = `12345678:${"x".repeat(35)}`;
describe("Telegram logging", () => {
  it("reports invalid stored settings without exposing validation inputs", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const serverUrl = "https://private.example.com/bot";
    expect(() =>
      parseTelegramIntegrationConfig({
        id: "integration",
        projectId: "project",
        config: JSON.stringify({ botToken: token, serverUrl, chatId: "" }),
      }),
    ).toThrow("Stored Telegram integration configuration is invalid");
    expect(log).toHaveBeenCalledWith(expect.any(String), {
      integrationId: "integration",
      projectId: "project",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
    expect(JSON.stringify(log.mock.calls)).not.toContain(serverUrl);
  });
  it("does not log secret-bearing invalid configuration", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await telegramPlugin.onTaskCreated(event, {
      integrationId: "integration",
      projectId: "project",
      config: { botToken: token, chatId: "" },
    });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
    expect(JSON.stringify(log.mock.calls)).not.toContain("botToken");
    expect(m.select).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });
  it.each(["created", "description"] as const)(
    "keeps %s delivery errors private and retries only queued notifications",
    async (kind) => {
      vi.stubEnv("KANEO_CLIENT_URL", "https://private-workspace.example.com");
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      function chain(rows: unknown[]) {
        const value = {
          from: () => value,
          innerJoin: () => value,
          leftJoin: () => value,
          where: () => value,
          limit: async () => rows,
        };
        return value;
      }
      m.select.mockReturnValueOnce(
        chain([
          {
            title: "Task",
            id: "task",
            actorName: "User",
            number: 1,
            status: "to-do",
            priority: "low",
            projectName: "Project",
            workspaceId: "workspace",
            projectId: "project",
          },
        ]),
      );
      m.send.mockRejectedValue(
        new Error(`Failed https://api.telegram.org/bot${token}`, {
          cause: { token },
        }),
      );
      const context = {
        integrationId: "integration",
        projectId: "project",
        config: {
          botToken: token,
          chatId: "chat",
          events: { taskDescriptionChanged: true },
        },
      };
      if (kind === "description") {
        await expect(
          telegramPlugin.onTaskDescriptionChanged(
            {
              ...event,
              oldDescription: null,
              newDescription: "private description",
            },
            context,
          ),
        ).rejects.toThrow("Description notification failed");
      } else {
        await expect(
          telegramPlugin.onTaskCreated(event, context),
        ).resolves.toBeUndefined();
      }
      expect(m.send).toHaveBeenCalledOnce();
      const output = inspect(log.mock.calls, { depth: null });
      expect(output).not.toContain(token);
      expect(output).not.toMatch(/https:|private description/);
      expect(output).toContain("Outbound request failed");
    },
  );
});
