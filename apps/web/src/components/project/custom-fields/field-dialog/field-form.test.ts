import { describe, expect, it } from "vite-plus/test";
import {
  EMPTY_FIELD_FORM,
  type FieldFormState,
  formFromField,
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
import type { CustomFieldDefinition } from "@/components/project/custom-fields/types";

const dropdown: FieldFormState = {
  ...EMPTY_FIELD_FORM,
  kind: "dropdown",
  name: "Size",
  options: ["Small", "Medium", "Large"],
  defaultValue: "Medium",
};

function definition(
  overrides: Partial<CustomFieldDefinition>,
): CustomFieldDefinition {
  return {
    id: "f1",
    projectId: "p1",
    name: "Field",
    type: "text",
    required: false,
    defaultValue: null,
    options: null,
    hiddenOptions: [],
    position: 0,
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

describe("formFromField", () => {
  it("reads a multiselect field as a dropdown that allows several", () => {
    expect(
      formFromField(
        definition({
          type: "multiselect",
          options: ["iOS", "Web"],
          defaultValue: '["Web"]',
        }),
      ),
    ).toMatchObject({
      kind: "dropdown",
      multiple: true,
      defaultValue: "",
      defaultValues: ["Web"],
    });
  });

  it("reads a checkbox without a default as unchecked", () => {
    expect(formFromField(definition({ type: "boolean" })).defaultValue).toBe(
      "false",
    );
  });
});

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
  it("resets the default when the type changes", () => {
    expect(setKind(dropdown, "boolean")).toMatchObject({
      kind: "boolean",
      defaultValue: "false",
      multiple: false,
    });
  });

  it("carries the default across allowing several", () => {
    const multiple = setMultiple(dropdown, true);
    expect(multiple).toMatchObject({
      defaultValue: "",
      defaultValues: ["Medium"],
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

describe("payloads", () => {
  it("creates a multiselect with a JSON default", () => {
    expect(
      toCreatePayload(
        {
          ...dropdown,
          multiple: true,
          defaultValue: "",
          defaultValues: ["Small"],
        },
        "p1",
      ),
    ).toEqual({
      projectId: "p1",
      name: "Size",
      type: "multiselect",
      required: false,
      defaultValue: '["Small"]',
      options: ["Small", "Medium", "Large"],
    });
  });

  it("leaves options out of other types and clears empty defaults", () => {
    expect(
      toUpdatePayload({
        ...EMPTY_FIELD_FORM,
        kind: "number",
        name: " Estimate ",
      }),
    ).toEqual({
      name: "Estimate",
      type: "number",
      required: false,
      defaultValue: null,
    });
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
