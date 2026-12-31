import { describe, expect, it } from "vite-plus/test";

import {
  canSaveField,
  toCreateFieldBody,
  validFieldDefault,
  type FieldForm,
} from "./field-form";

const form: FieldForm = {
  name: " Platform ",
  type: "text",
  required: true,
  optionsText: "Android, iOS",
  defaultValue: "Android",
};

describe("required custom field defaults", () => {
  it.each([
    ["0", true],
    ["-1.25", true],
    [" 2e+3 ", true],
    ["1e999", false],
    ["0x10", false],
    [".5", false],
    ["12px", false],
  ])("validates numeric default %s", (value, valid) => {
    expect(validFieldDefault("number", value, [])).toBe(valid);
  });

  it.each([
    ["2024-02-29", true],
    ["2026-10-17T12:30:00.000Z", true],
    ["2025-02-29", false],
    ["10/17/2026", false],
    ["2026-10-17T25:00:00Z", false],
  ])("validates calendar default %s", (value, valid) => {
    expect(validFieldDefault("date", value, [])).toBe(valid);
  });

  it("only accepts boolean literals", () => {
    expect(validFieldDefault("boolean", "false", [])).toBe(true);
    expect(validFieldDefault("boolean", "true", [])).toBe(true);
    expect(validFieldDefault("boolean", "yes", [])).toBe(false);
  });

  it("requires dropdown defaults to match a current option", () => {
    expect(
      canSaveField({ ...form, type: "dropdown", optionsText: "Android" }),
    ).toBe(true);
    expect(
      canSaveField({ ...form, type: "dropdown", optionsText: "iOS" }),
    ).toBe(false);
  });

  it.each([
    ['["Android","iOS"]', true],
    ["[]", false],
    ["Android", false],
    ['["Web"]', false],
    ['["Android",1]', false],
  ])("validates multiselect default %s", (value, valid) => {
    expect(validFieldDefault("multiselect", value, ["Android", "iOS"])).toBe(
      valid,
    );
  });

  it("enforces minimum option counts even on optional fields", () => {
    expect(
      canSaveField({
        ...form,
        type: "multiselect",
        required: false,
        optionsText: "Android, Android",
      }),
    ).toBe(false);
    expect(
      canSaveField({
        ...form,
        type: "dropdown",
        required: false,
        optionsText: "",
      }),
    ).toBe(false);
  });

  it("checks defaults when Required is switched on", () => {
    expect(canSaveField({ ...form, required: false, defaultValue: "" })).toBe(
      true,
    );
    expect(canSaveField({ ...form, defaultValue: " " })).toBe(false);
    expect(canSaveField({ ...form, name: " " })).toBe(false);
  });
});

describe("create payload", () => {
  it("trims the field name but preserves spaces in a text default", () => {
    expect(toCreateFieldBody({ ...form, defaultValue: " Android " })).toEqual({
      name: "Platform",
      type: "text",
      required: true,
      defaultValue: " Android ",
    });
  });

  it("omits the hidden default after Required is switched off", () => {
    expect(
      toCreateFieldBody({ ...form, required: false }).defaultValue,
    ).toBeUndefined();
  });

  it("sends normalized options and trims non-text defaults", () => {
    expect(
      toCreateFieldBody({
        ...form,
        type: "dropdown",
        defaultValue: " Android ",
        optionsText: " Android, Android, , iOS, ",
      }),
    ).toMatchObject({
      options: ["Android", "iOS"],
      defaultValue: "Android",
    });
  });
});
