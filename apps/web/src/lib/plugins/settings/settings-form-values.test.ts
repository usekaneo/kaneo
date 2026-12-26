import type { SettingsSchema } from "@kaneo/plugin-sdk";
import { describe, expect, it } from "vite-plus/test";
import {
  hasSettingsChanges,
  toFormValues,
  toSettingsPayload,
} from "./settings-form-values";

const schema = {
  label: { type: "text", label: "Label", default: "Ops" },
  notes: { type: "text", label: "Notes", multiline: true },
  token: { type: "secret", label: "Token" },
  webhook: { type: "secret", label: "Webhook" },
  limit: { type: "number", label: "Limit", min: 1, max: 10 },
  enabled: { type: "boolean", label: "Enabled", default: true },
  mode: {
    type: "select",
    label: "Mode",
    options: [
      { value: "fast", label: "Fast" },
      { value: "safe", label: "Safe" },
    ],
  },
  days: {
    type: "multiselect",
    label: "Days",
    options: [
      { value: "mon", label: "Monday" },
      { value: "tue", label: "Tuesday" },
    ],
    default: ["mon"],
  },
} satisfies SettingsSchema;

describe("toFormValues", () => {
  it("applies defaults and starts secrets in their configured state", () => {
    expect(toFormValues(schema, { limit: 3, mode: "gone" }, ["token"])).toEqual(
      {
        label: "Ops",
        notes: "",
        token: { mode: "keep" },
        webhook: { mode: "replace", value: "" },
        limit: "3",
        enabled: true,
        mode: "",
        days: ["mon"],
      },
    );
  });
});

describe("toSettingsPayload", () => {
  const base = toFormValues(schema, { limit: 3 }, ["token"]);

  it("sends only changed fields while keeping configured secrets", () => {
    const edited = { ...base, days: ["tue"] };
    expect(hasSettingsChanges(schema, base, edited)).toBe(true);
    expect(toSettingsPayload(schema, edited, base)).toEqual({ days: ["tue"] });
  });

  it("replaces, clears and ignores blank secrets", () => {
    expect(
      toSettingsPayload(schema, {
        ...base,
        token: { mode: "clear" },
        webhook: { mode: "replace", value: "https://hooks.test" },
      }),
    ).toMatchObject({ token: null, webhook: "https://hooks.test" });

    const blank = { ...base, token: { mode: "replace" as const, value: "  " } };
    expect(hasSettingsChanges(schema, base, blank)).toBe(false);
    expect(toSettingsPayload(schema, blank)).not.toHaveProperty("token");
  });

  it("converts numbers and keeps invalid input for server validation", () => {
    expect(toSettingsPayload(schema, { ...base, limit: "" }).limit).toBeNull();
    expect(toSettingsPayload(schema, { ...base, limit: " 7 " }).limit).toBe(7);
    expect(toSettingsPayload(schema, { ...base, limit: "abc" }).limit).toBe(
      "abc",
    );
  });
});
