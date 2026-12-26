import { describe, expect, it } from "vite-plus/test";
import { planChoiceValueChanges } from "../../../apps/api/src/custom-field/plan-choice-value-changes";

describe("planChoiceValueChanges", () => {
  it("converts each distinct value once when allowing several", () => {
    expect(
      planChoiceValueChanges({
        values: ["Small", "Small", "", null],
        from: "dropdown",
        to: "multiselect",
        removedOptions: [],
      }),
    ).toEqual([{ from: "Small", to: '["Small"]' }]);
  });

  it("rejects turning off several picks while a task has more than one", () => {
    expect(() =>
      planChoiceValueChanges({
        values: ['["iOS"]', '["iOS","Web"]'],
        from: "multiselect",
        to: "dropdown",
        removedOptions: [],
      }),
    ).toThrow("more than one option");
  });
});
