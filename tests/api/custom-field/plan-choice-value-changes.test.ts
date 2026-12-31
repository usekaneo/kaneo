import { expect, it } from "vite-plus/test";
import { planChoiceValueChanges } from "../../../apps/api/src/custom-field/plan-choice-value-changes";

it("converts distinct and empty selections once when returning to dropdown", () => {
  expect(
    planChoiceValueChanges({
      values: ['["Small"]', '["Small"]', "[]", "", null],
      from: "multiselect",
      to: "dropdown",
      removedOptions: [],
    }),
  ).toEqual([
    { from: '["Small"]', to: "Small" },
    { from: "[]", to: "" },
  ]);
});
