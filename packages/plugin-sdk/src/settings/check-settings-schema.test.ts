import { describe, expect, it } from "vite-plus/test";
import { checkSettingsSchema } from "./check-settings-schema.js";
import type { SettingsSchema } from "./types.js";

const options = [
  { value: "fast", label: "Fast" },
  { value: "safe", label: "Safe" },
];
const mode = { type: "select", label: "Mode", options } as const;
const days = { type: "multiselect", label: "Days", options } as const;
const limit = { type: "number", label: "Limit", min: 1, max: 10 } as const;

describe("checkSettingsSchema", () => {
  it("accepts minimal and configured fields in the same schema", () => {
    const schema = {
      name: {
        type: "text",
        label: "Name",
        multiline: true,
        description: "On the board",
      },
      token: {
        type: "secret",
        label: "Token",
        placeholder: "abc",
        required: true,
      },
      limit: { ...limit, step: 1, default: 5 },
      enabled: { type: "boolean", label: "Enabled" },
      mode: { ...mode, required: true, default: "safe" },
      days: { ...days, default: ["fast", "safe"] },
      empty: { ...mode, options: [] },
    } satisfies SettingsSchema;
    expect(checkSettingsSchema(schema)).toEqual([]);
  });

  it("rejects null and arrays at the schema boundary", () => {
    expect(checkSettingsSchema(null)).toEqual([
      "Settings must be an object of fields",
    ]);
    expect(checkSettingsSchema([])).toEqual([
      "Settings must be an object of fields",
    ]);
  });

  it("reports malformed fields, including inherited type names", () => {
    expect(
      checkSettingsSchema({
        mode: "select",
        size: { label: "Size" },
        limit: { type: "slider", label: "Limit" },
        proto: { type: "toString", label: "Proto" },
      }),
    ).toEqual([
      'Setting "mode" must be an object',
      'Setting "size" needs a type',
      'Setting "limit" has an unknown type "slider"',
      'Setting "proto" has an unknown type "toString"',
    ]);
  });

  it("identifies each invalid field property", () => {
    expect(
      checkSettingsSchema({
        name: { type: "text", description: 1, multiline: "yes", default: 2 },
        token: { type: "secret", label: "Token", placeholder: false },
        enabled: { type: "boolean", label: "Enabled", default: "true" },
        mode: { ...mode, required: 1 },
      }),
    ).toEqual([
      'Setting "name" needs a label',
      'Setting "name" description must be text',
      'Setting "name" multiline must be true or false',
      'Setting "name" default must be text',
      'Setting "token" placeholder must be text',
      'Setting "enabled" default must be true or false',
      'Setting "mode" required must be true or false',
    ]);
  });

  it("rejects nonfinite numbers, inverted bounds and out-of-range defaults", () => {
    expect(
      checkSettingsSchema({
        limit: { ...limit, min: "1", max: Number.NaN, step: Infinity },
        upside: { ...limit, min: 11 },
        low: { ...limit, default: 0 },
        high: { ...limit, default: 11 },
      }),
    ).toEqual([
      'Setting "limit" min must be a number',
      'Setting "limit" max must be a number',
      'Setting "limit" step must be a number',
      'Setting "upside" min is greater than max',
      'Setting "low" default must be at least 1',
      'Setting "high" default must be at most 10',
    ]);
  });

  it("identifies missing and malformed choices by field and index", () => {
    expect(
      checkSettingsSchema({
        mode: { type: "select", label: "Mode" },
        days: { ...days, options: [options[0], null, { value: "safe" }] },
      }),
    ).toEqual([
      'Setting "mode" is a select without options',
      'Setting "days" option 2 needs a text value and label',
      'Setting "days" option 3 needs a text value and label',
    ]);
  });

  it("distinguishes single and multiple defaults and checks membership", () => {
    expect(
      checkSettingsSchema({
        mode: { ...mode, default: "slow" },
        speed: { ...mode, default: ["fast"] },
        days: { ...days, default: "fast" },
        mixed: { ...days, default: ["fast", 1] },
        tags: { ...days, default: ["fast", "slow"] },
      }),
    ).toEqual([
      'Setting "mode" default "slow" is not one of its options',
      'Setting "speed" default must be an option value',
      'Setting "days" default must be a list of option values',
      'Setting "mixed" default must be a list of option values',
      'Setting "tags" default "slow" is not one of its options',
    ]);
  });
});
