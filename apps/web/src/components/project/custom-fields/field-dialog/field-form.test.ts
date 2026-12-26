import { describe, expect, it } from "vite-plus/test";
import {
  EMPTY_FIELD_FORM,
  type FieldFormState,
  getFormIssue,
  removeOption,
  renameOption,
  setKind,
  setMultiple,
  toCreatePayload,
  toggleOptionHidden,
  toUpdatePayload,
  visibleOptions,
} from "@/components/project/custom-fields/field-dialog/field-form";

const dropdown: FieldFormState = {
  ...EMPTY_FIELD_FORM,
  kind: "dropdown",
  name: "Size",
  options: ["Small", "Medium", "Large"],
  defaultValue: "Medium",
};

describe("options", () => {
  it("drops the default with a removed option", () => {
    expect(removeOption(dropdown, "Medium")).toMatchObject({
      options: ["Small", "Large"],
      defaultValue: "",
    });
  });

  it("renames the default with its option and refuses duplicates", () => {
    expect(renameOption(dropdown, "Medium", " M ")).toMatchObject({
      options: ["Small", "M", "Large"],
      defaultValue: "M",
    });
    expect(renameOption(dropdown, "Medium", "Small")).toBe(dropdown);
    expect(renameOption(dropdown, "Medium", " ")).toBe(dropdown);
  });
});

describe("type changes", () => {
  it("drops the old options and default when converting to a checkbox", () => {
    expect(toUpdatePayload(setKind(dropdown, "boolean"))).toEqual({
      name: "Size",
      type: "boolean",
      required: false,
      defaultValue: "false",
    });
  });

  it("carries the default across allowing several", () => {
    const multiple = setMultiple(dropdown, true);
    expect(toCreatePayload(multiple, "p1")).toMatchObject({
      type: "multiselect",
      defaultValue: '["Medium"]',
    });
    expect(setMultiple(multiple, false)).toMatchObject({
      defaultValue: "Medium",
      defaultValues: [],
    });
  });
});

describe("getFormIssue", () => {
  it("needs at least two options when several are allowed", () => {
    expect(
      getFormIssue({ ...dropdown, multiple: true, options: ["Small"] }),
    ).toBe("moreOptionsRequired");
  });

  it("requires a default on required dropdowns and multiselects", () => {
    expect(getFormIssue({ ...dropdown, required: true })).toBeNull();
    expect(
      getFormIssue({
        ...dropdown,
        multiple: true,
        required: true,
        defaultValue: "",
        defaultValues: [],
      }),
    ).toBe("defaultRequired");
  });
});

describe("hidden options", () => {
  it("hides an option and clears it from the defaults", () => {
    const hidden = toggleOptionHidden(
      { ...dropdown, defaultValues: ["Medium", "Large"] },
      "Medium",
    );
    expect(hidden.hiddenOptions).toEqual(["Medium"]);
    expect(hidden.defaultValue).toBe("");
    expect(hidden.defaultValues).toEqual(["Large"]);
    expect(visibleOptions(hidden)).toEqual(["Small", "Large"]);

    const shown = toggleOptionHidden(hidden, "Medium");
    expect(shown.hiddenOptions).toEqual([]);
    expect(visibleOptions(shown)).toEqual(["Small", "Medium", "Large"]);
  });

  it("keeps hidden options in step with renames and removals", () => {
    const hidden = toggleOptionHidden(dropdown, "Large");
    expect(renameOption(hidden, "Large", "XL").hiddenOptions).toEqual(["XL"]);
    expect(removeOption(hidden, "Large").hiddenOptions).toEqual([]);
  });
});
