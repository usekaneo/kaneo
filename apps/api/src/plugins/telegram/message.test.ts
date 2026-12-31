import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { NotificationTask } from "../notifications/task";
import { sendTelegramMessage } from "./message";

const postToTelegram = vi.hoisted(() => vi.fn());

vi.mock("./client", () => ({ postToTelegram }));

const task = {
  id: "task",
  title: "Fix login",
  number: 1,
  status: "to-do",
  priority: "low",
  columnName: "To do",
  projectId: "project",
  projectName: "Project",
  workspaceId: "workspace",
  actorName: "Ada",
  path: "/acme/task/KAN-1",
  taskUrl: "http://localhost:5173/acme/task/KAN-1",
} satisfies NotificationTask;

const config = {
  botToken: `12345678:${"x".repeat(35)}`,
  chatId: "-1001234567890",
};

beforeEach(() => {
  postToTelegram.mockReset();
  postToTelegram.mockResolvedValue(undefined);
});

describe("sendTelegramMessage link preview", () => {
  it("keeps the preview when the setting is off or missing", async () => {
    await sendTelegramMessage(config, "Moved", "Ada moved it", task);

    expect(postToTelegram).toHaveBeenCalledWith(
      config.botToken,
      expect.objectContaining({ disable_web_page_preview: false }),
      undefined,
    );
  });

  it("hides the preview when the setting is on", async () => {
    await sendTelegramMessage(
      { ...config, disableLinkPreview: true },
      "Moved",
      "Ada moved it",
      task,
    );

    expect(postToTelegram).toHaveBeenCalledWith(
      config.botToken,
      expect.objectContaining({ disable_web_page_preview: true }),
      undefined,
    );
  });
});
