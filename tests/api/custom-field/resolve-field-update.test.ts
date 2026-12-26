import { describe, expect, it } from "vite-plus/test";
import {
  type CurrentCustomField,
  resolveFieldUpdate,
} from "../../../apps/api/src/custom-field/resolve-field-update";

const dropdown: CurrentCustomField = {
  name: "Size",
  type: "dropdown",
  required: false,
  defaultValue: "Medium",
  options: ["Small", "Medium", "Large"],
  hiddenOptions: [],
};

describe("resolveFieldUpdate", () => {
  it("keeps a default consistent with its normalized choice, without trimming free text", () => {
    expect(
      resolveFieldUpdate(dropdown, { defaultValue: " Small " }).defaultValue,
    ).toBe("Small");
    const text = { ...dropdown, type: "text", options: null };
    expect(
      resolveFieldUpdate(text, { defaultValue: " keep " }).defaultValue,
    ).toBe(" keep ");
  });

  it("preserves hidden options when editing unrelated fields", () => {
    const field = {
      ...dropdown,
      options: '["Small",1,"Medium","Large"]',
      hiddenOptions: ["Large"],
    };

    expect(resolveFieldUpdate(field, { name: "  T-shirt size " })).toEqual({
      ...dropdown,
      hiddenOptions: ["Large"],
      name: "T-shirt size",
      removedOptions: [],
    });
  });

  it("rejects removing the existing default", () => {
    expect(() =>
      resolveFieldUpdate(dropdown, { options: ["Small", "Large"] }),
    ).toThrow("Default value must be one of the dropdown options");
  });

  it("clears the default with null", () => {
    expect(
      resolveFieldUpdate(dropdown, { defaultValue: null }).defaultValue,
    ).toBeNull();
  });

  it("rejects options on fields without options", () => {
    expect(() =>
      resolveFieldUpdate(
        { ...dropdown, type: "text", options: null, defaultValue: null },
        { options: ["a"] },
      ),
    ).toThrow("Only dropdown and multiselect fields have options");
  });
});
