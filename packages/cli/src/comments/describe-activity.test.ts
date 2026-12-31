import { describe, expect, it } from "vite-plus/test";
import type { TaskActivity } from "../api/activity.js";
import {
  activityActor,
  describeActivity,
  excerpt,
  toActivityEntry,
  toActivityJson,
} from "./describe-activity.js";

const lookups = {
  members: new Map([
    ["u1", "Ada Lovelace"],
    ["u2", "Grace Hopper"],
  ]),
  statuses: new Map([["in-progress", "Working"]]),
  now: new Date(2026, 9, 8, 15, 0),
};

const activity = (overrides: Partial<TaskActivity>): TaskActivity => ({
  id: "a1",
  type: "comment",
  createdAt: "2026-10-08T10:00:00.000Z",
  userId: "u1",
  content: null,
  eventData: null,
  externalUserName: null,
  ...overrides,
});

const summary = (overrides: Partial<TaskActivity>) =>
  describeActivity(activity(overrides), lookups).summary;

describe("describeActivity", () => {
  it("uses project names and falls back for removed columns", () => {
    expect(
      summary({
        type: "status_changed",
        eventData: { oldStatus: "in-review", newStatus: "in-progress" },
      }),
    ).toBe("changed status from In Review to Working");
  });

  it("keeps an unknown priority as plain text", () => {
    expect(
      summary({
        type: "priority_changed",
        eventData: { oldPriority: "high", newPriority: "constructor" },
      }),
    ).toBe("changed priority from High to constructor");
  });

  it("describes assignments", () => {
    expect(
      summary({
        type: "assignee_changed",
        eventData: { newAssigneeId: "u2" },
      }),
    ).toBe("assigned Grace Hopper");
    expect(
      summary({
        type: "assignee_changed",
        eventData: { isSelfAssigned: true },
      }),
    ).toBe("assigned themselves");
  });

  it("uses the chosen zone for calendar days and local time for legacy timestamps", () => {
    const october12 = new Date(2026, 9, 12, 12).toISOString();
    const january3 = new Date(2027, 0, 3, 12).toISOString();
    expect(
      summary({
        type: "due_date_changed",
        eventData: {
          oldDueDate: "2026-10-07T10:00:00.000Z",
          oldDueDateTimeZone: "Pacific/Honolulu",
          newDueDate: "2026-10-07T10:00:00.000Z",
          newDueDateTimeZone: "Pacific/Kiritimati",
        },
      }),
    ).toBe("changed the due date from Oct 7 to Oct 8");
    expect(
      summary({
        type: "due_date_changed",
        eventData: { oldDueDate: null, newDueDate: october12 },
      }),
    ).toBe("set the due date to Oct 12");
    expect(
      summary({
        type: "due_date_changed",
        eventData: {
          oldDueDate: october12,
          newDueDate: january3,
        },
      }),
    ).toBe("changed the due date from Oct 12 to Jan 3, 2027");
    expect(
      summary({
        type: "due_date_changed",
        eventData: { oldDueDate: october12, newDueDate: null },
      }),
    ).toBe("cleared the due date");
  });

  it("describes renames and moves", () => {
    expect(
      summary({
        type: "title_changed",
        eventData: { oldTitle: "Fix login", newTitle: "Fix login redirect" },
      }),
    ).toBe('renamed the task from "Fix login" to "Fix login redirect"');
    expect(
      summary({
        type: "moved",
        eventData: { fromProjectName: "Kaneo Web", toProjectName: "Mobile" },
      }),
    ).toBe("moved the task from Kaneo Web to Mobile");
  });

  it("falls back to the stored text, then the type", () => {
    expect(summary({ type: "status_changed", content: "moved it" })).toBe(
      "moved it",
    );
    expect(summary({ type: "label_assigned" })).toBe("label assigned");
  });
});

describe("activityActor", () => {
  it("prefers the imported author", () => {
    expect(
      activityActor(activity({ externalUserName: "octocat" }), lookups.members),
    ).toEqual({ id: null, name: "octocat" });
  });

  it("is null without a user", () => {
    expect(
      activityActor(activity({ userId: null }), lookups.members),
    ).toBeNull();
  });
});

describe("toActivityJson", () => {
  it("joins the summary and detail into the message", () => {
    expect(
      toActivityJson(
        toActivityEntry(
          activity({ content: "**Ship** it\n\n- after review" }),
          lookups,
        ),
      ),
    ).toEqual({
      id: "a1",
      type: "comment",
      actor: { id: "u1", name: "Ada Lovelace" },
      message: "commented: Ship it • after review",
      createdAt: "2026-10-08T10:00:00.000Z",
    });
  });
});

describe("excerpt", () => {
  it("caps long text", () => {
    const text = excerpt("a".repeat(300)) ?? "";
    expect([...text]).toHaveLength(240);
    expect(text.endsWith("…")).toBe(true);
  });
});
