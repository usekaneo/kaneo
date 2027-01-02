import german from "@i18n/de-DE.json";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Notification } from "./api/types";
import {
  describeActivity,
  describeNotification,
  field,
  notificationActor,
} from "./describe";
import { formatDate } from "./format";
import { i18n } from "./i18n";

vi.mock("./api/client", () => ({ resolveUrl: vi.fn() }));

describe("custom field activity on tasks and in the workspace", () => {
  const type = "custom_field_changed";

  afterEach(async () => {
    vi.useRealTimers();
    await i18n.changeLanguage("en-US");
  });

  it("keeps an explicit false distinct from clearing the field", () => {
    const field = { fieldName: "Approved", fieldType: "boolean" };
    expect(
      describeActivity(type, { ...field, oldValue: null, newValue: "false" }),
    ).toBe("set “Approved” to “Unchecked”");
    expect(
      describeActivity(type, { ...field, oldValue: "false", newValue: "true" }),
    ).toBe("changed “Approved” from “Unchecked” to “Checked”");
    expect(
      describeActivity(type, { ...field, oldValue: "true", newValue: null }),
    ).toBe("cleared “Approved” (was “Checked”)");
  });

  it("shows literal labels without treating them as Markdown or translations", () => {
    expect(
      describeActivity(type, {
        fieldName: "R&D <teams>",
        fieldType: "multiselect",
        oldValue: '["A_B","C#"]',
        newValue: '["<web>","{{from}}","$t(mobile:activity.title)"]',
      }),
    ).toBe(
      "changed “R&D <teams>” from “A_B, C#” to “<web>, {{from}}, $t(mobile:activity.title)”",
    );
  });

  it("formats the calendar day and sentence in the current locale", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1));
    const event = {
      fieldName: "Start",
      fieldType: "date",
      oldValue: "2024-02-29",
      newValue: null,
    };
    expect(describeActivity(type, event)).toBe(
      "cleared “Start” (was “Feb 29, 2024”)",
    );
    i18n.addResourceBundle("de-DE", "mobile", german.mobile);
    await i18n.changeLanguage("de-DE");
    expect(describeActivity(type, event)).toBe(
      "hat „Start“ geleert (zuvor „29. Feb. 2024“)",
    );
  });

  it("does not invent a change when data is missing", () => {
    expect(describeActivity(type, undefined, "edited Size")).toBe(
      "edited Size",
    );
    expect(describeActivity(type, { fieldName: "Size", oldValue: "S" })).toBe(
      "updated a custom field",
    );
  });
});

it("names the person who was unassigned, unless the entry is too old to know", () => {
  expect(describeActivity("unassigned", { oldAssignee: "Ada" })).toBe(
    "unassigned Ada",
  );
  expect(describeActivity("unassigned", {})).toBe("removed the assignee");
});

it("describes the due day in the original calendar zone", () => {
  const message = describeActivity("due_date_changed", {
    newDueDate: "2026-04-05T17:00:00.000Z",
    newDueDateTimeZone: "Asia/Bangkok",
  });
  expect(message).toContain(formatDate("2026-04-06"));
});

const comment: Notification = {
  id: "n",
  userId: "u",
  type: "task_comment",
  createdAt: "2026-03-09",
};

describe("notification payloads", () => {
  it("keeps false and zero, and ignores missing or non-object data", () => {
    expect(field({ taskNumber: 0 }, "taskNumber")).toBe("0");
    expect(field({ isSelfAssigned: false }, "isSelfAssigned")).toBe("false");
    expect(field({}, "taskNumber")).toBeNull();
    expect(field(["task"], "0")).toBeNull();
    expect(
      describeActivity("assignee_changed", {
        newAssignee: "Ada",
        isSelfAssigned: true,
      }),
    ).toBe("self-assigned this");
  });

  it("uses the same actor for the avatar and the comment title", () => {
    const n = {
      ...comment,
      eventData: {
        userName: "Ada",
        authorName: "Lin",
        actorName: "Sam",
        comment: "**Ready**",
        excerpt: "draft",
      },
    };
    expect(notificationActor(n)).toBe("Ada");
    expect(describeNotification(n)).toEqual({
      title: "Ada commented",
      body: "Ready",
    });
  });

  it("falls back to older author fields and the task title", () => {
    expect(
      describeNotification({
        ...comment,
        type: "task_mention",
        eventData: {
          authorName: "Lin",
          actorName: "Sam",
          excerpt: "See [this](url)",
        },
      }),
    ).toEqual({ title: "Lin mentioned you", body: "See this" });
    expect(
      describeNotification({
        ...comment,
        eventData: { actorName: "Sam", taskTitle: "Release" },
      }),
    ).toEqual({ title: "Sam commented", body: "Release" });
  });
});
