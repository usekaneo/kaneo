import german from "@i18n/de-DE.json";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { describeActivity } from "./describe";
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
