import { describe, expect, it } from "vite-plus/test";
import { getLocalizedDeliveryContent } from "./delivery-copy";

describe("getLocalizedDeliveryContent", () => {
  it("uses a generic time entry message without a task or locale", () => {
    expect(
      getLocalizedDeliveryContent("time_entry_created", {}, null)?.body,
    ).toBe("Time tracking started on a task");
  });

  it("uses the locale's plural forms for the reminder lead time", () => {
    const body = (minutes: number) =>
      getLocalizedDeliveryContent(
        "due_date_reminder",
        { taskTitle: "A", leadTimeMinutes: minutes },
        "ru-RU",
      )?.body;
    expect(body(0)).toBe("Скоро истекает срок выполнения задачи «A»");
    expect(body(60)).toMatch(/ 1 час$/);
    expect(body(300)).toMatch(/ 5 часов$/);
    expect(body(122)).toMatch(/ 2 часа 2 минуты$/);
  });

  it.each([
    [1, "1 minute"],
    [1440, "1 day"],
    [43199, "29 days, 23 hours, 59 minutes"],
  ] as const)(
    "formats all remaining units for %i minutes",
    (leadTimeMinutes, expected) => {
      const data = Object.freeze({ taskTitle: "A", leadTimeMinutes });
      expect(
        getLocalizedDeliveryContent("due_date_reminder", data, "en-US")?.body,
      ).toBe(`A is due in ${expected}`);
    },
  );

  it("localizes a blank mention author", () => {
    expect(
      getLocalizedDeliveryContent(
        "task_mention",
        { mentionerName: "   ", taskTitle: "A" },
        "de-DE",
      )?.body,
    ).toBe("Jemand hat dich in „A“ erwähnt");
  });

  it("preserves named authors and uses the recipient's anonymous label", () => {
    expect(
      getLocalizedDeliveryContent(
        "task_mention",
        { mentionerName: "Ada", taskTitle: "A" },
        "de",
      )?.title,
    ).toBe("Ada hat dich erwähnt");
    expect(
      getLocalizedDeliveryContent("task_mention", { taskTitle: "A" }, "xx")
        ?.title,
    ).toBe("Someone mentioned you");
  });

  it("returns null when another required placeholder is missing", () => {
    expect(
      getLocalizedDeliveryContent(
        "task_mention",
        { mentionerName: "Ada", taskTitle: null },
        "de-DE",
      ),
    ).toBeNull();
  });

  it("returns null for types without copy", () => {
    expect(
      getLocalizedDeliveryContent("constructor", { taskTitle: "A" }, "en-US"),
    ).toBeNull();
  });

  it("treats a column slug named like an object key as a custom column", () => {
    expect(
      getLocalizedDeliveryContent(
        "task_status_changed",
        { taskTitle: "A", oldStatus: "to-do", newStatus: "constructor" },
        "en-US",
      )?.body,
    ).toBe('Task "A" status changed from "To Do" to "Constructor"');
  });
});
