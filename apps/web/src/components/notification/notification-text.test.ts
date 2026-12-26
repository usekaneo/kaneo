import i18n from "i18next";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import english from "@i18n/en-US.json";
import russian from "@i18n/ru-RU.json";
import type { Notification } from "@/types/notification";
import {
  getNotificationContent,
  getNotificationTitle,
} from "./notification-text";

beforeAll(async () => {
  await i18n.init({
    lng: "en-US",
    resources: { "en-US": english, "ru-RU": russian },
  });
});

afterEach(async () => {
  await i18n.changeLanguage("en-US");
});

function notification(
  type: string,
  eventData: Record<string, unknown>,
): Notification {
  return {
    id: "notification-1",
    userId: "user-1",
    title: null,
    content: null,
    type,
    eventData,
    isRead: false,
    createdAt: "2026-07-12T10:00:00.000Z",
    updatedAt: "2026-07-12T10:00:00.000Z",
  } as unknown as Notification;
}

describe("notification display content", () => {
  it("renders comment notifications with their preview", () => {
    const item = notification("task_comment", {
      taskTitle: "Launch website",
      commenterName: "Mina",
      commentPreview: "Ready for review",
    });

    expect(getNotificationTitle(item, i18n.t)).toBe(
      "Mina commented on your task",
    );
    expect(getNotificationContent(item, i18n.t)).toBe(
      "New comment on Launch website: Ready for review",
    );
  });

  it("uses localized mixed units for delayed reminders", async () => {
    const message = (leadTimeMinutes: number) =>
      getNotificationContent(
        notification("due_date_reminder", {
          taskTitle: "Launch",
          leadTimeMinutes,
        }),
        i18n.t,
      );
    expect(message(2880)).toBe("Launch is due in 2 days");
    expect(message(0)).toBe("Launch is due soon");
    expect(message(1501)).toBe("Launch is due in 1 day, 1 hour, 1 minute");
    await i18n.changeLanguage("ru-RU");
    expect(message(122)).toMatch(/ 2 часа 2 минуты$/);
  });
});
