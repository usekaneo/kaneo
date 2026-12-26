import english from "@i18n/en-US.json";
import { createInstance } from "i18next";
import { describe, expect, it } from "vite-plus/test";
import type { WorkspaceActivity } from "@/fetchers/activity/get-workspace-activities";
import { formatDateMedium } from "@/lib/format";
import { describeActivity } from "./describe-activity";

function activity(overrides: Partial<WorkspaceActivity>): WorkspaceActivity {
  return {
    id: "activity-1",
    type: "comment",
    createdAt: "2026-10-02T10:00:00.000Z",
    eventData: null,
    excerpt: null,
    userId: "user-1",
    userName: "Mira",
    userImage: null,
    externalUserName: null,
    externalUserAvatar: null,
    taskId: "task-1",
    taskTitle: "Fix reconnect loop",
    taskNumber: 135,
    projectId: "project-1",
    projectSlug: "WEB",
    ...overrides,
  };
}

describe("describeActivity", () => {
  const translations = createInstance();
  void translations.init({
    lng: "en-US",
    resources: { "en-US": english },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  const t = translations.t;

  describe("custom field history", () => {
    function describeChange(
      eventData: WorkspaceActivity["eventData"],
      excerpt: string | null = null,
    ) {
      return describeActivity(
        activity({ type: "custom_field_changed", eventData, excerpt }),
        t,
      );
    }

    it("distinguishes an unchecked checkbox from a cleared field", () => {
      const field = { fieldName: "Paid", fieldType: "boolean" };
      expect(
        describeChange({ ...field, oldValue: null, newValue: "false" }),
      ).toBe("set “Paid” to “Unchecked”");
      expect(
        describeChange({ ...field, oldValue: "true", newValue: null }),
      ).toBe("cleared “Paid” (was “Checked”)");
    });

    it("shows all selected options, including changes after the first two", () => {
      expect(
        describeChange({
          fieldName: "Platforms",
          fieldType: "multiselect",
          oldValue: '["Web","iOS","Android"]',
          newValue: '["Web","iOS","Desktop"]',
        }),
      ).toBe(
        "changed “Platforms” from “Web, iOS, Android” to “Web, iOS, Desktop”",
      );
    });

    it("preserves literal labels that look like encoded values", () => {
      expect(
        describeChange({
          fieldName: "Response",
          fieldType: "dropdown",
          oldValue: "false",
          newValue: "[]",
        }),
      ).toBe("changed “Response” from “false” to “[]”");
    });

    it("keeps calendar dates on the recorded day and preserves unreadable dates", () => {
      expect(
        describeChange({
          fieldName: "Ship date",
          fieldType: "date",
          oldValue: "soon",
          newValue: "2026-03-09",
        }),
      ).toBe("changed “Ship date” from “soon” to “Mar 9, 2026”");
    });

    it("uses the stored excerpt or a localized fallback for incomplete events", () => {
      expect(
        describeChange({ fieldName: "Budget", oldValue: "0" }, "edited Budget"),
      ).toBe("edited Budget");
      expect(
        describeChange({ fieldName: "Size", oldValue: {}, newValue: "M" }),
      ).toBe("updated a custom field");
      expect(
        describeChange({
          fieldId: "internal-id",
          oldValue: null,
          newValue: "M",
        }),
      ).toBe("updated a custom field");
    });
  });

  it("shows each due day in the zone where it was selected", () => {
    const instant = "2026-04-05T17:00:00.000Z";
    expect(
      describeActivity(
        activity({
          type: "due_date_changed",
          eventData: {
            oldDueDate: instant,
            oldDueDateTimeZone: "America/New_York",
            newDueDate: instant,
            newDueDateTimeZone: "Asia/Bangkok",
          },
        }),
        t,
      ),
    ).toBe(
      t("activity:changedDueDate", {
        from: formatDateMedium("2026-04-05"),
        to: formatDateMedium("2026-04-06"),
      }),
    );
  });

  it("uses configured status names and falls back for deleted columns", () => {
    expect(
      describeActivity(
        activity({
          type: "status_changed",
          eventData: {
            oldStatus: "removed-lane",
            newStatus: "review",
            newStatusName: "Awaiting approval",
          },
        }),
        t,
      ),
    ).toBe("changed status from Removed Lane to Awaiting approval");
  });

  it("falls back to the stored text for events without event data", () => {
    expect(
      describeActivity(
        activity({
          type: "status_changed",
          excerpt: "changed status from to-do to done",
        }),
        t,
      ),
    ).toBe("changed status from to-do to done");
  });
});
