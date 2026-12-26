import { describe, expect, it, vi } from "vite-plus/test";
import { rootFilterEntries, subjectFilterEntries } from "./filter-entries";
import type { FilterSubject } from "./filter-subject";

const subject = (overrides: Partial<FilterSubject>): FilterSubject => ({
  id: "priority",
  label: "Priority",
  icon: null,
  kind: "core",
  operators: { positive: "is", negative: "is not" },
  options: [
    { value: "high", label: "High" },
    { value: "low", label: "Low" },
  ],
  selected: ["high"],
  negated: false,
  onToggle: vi.fn(),
  onNegate: vi.fn(),
  onClear: vi.fn(),
  emptyLabel: "None",
  ...overrides,
});

const priority = subject({});
const size = subject({
  id: "customField:size",
  label: "Size",
  kind: "customField",
  options: [{ value: "L", label: "Large" }],
  selected: [],
});

describe("rootFilterEntries", () => {
  it("groups custom fields before searching subjects and values together", () => {
    const initial = rootFilterEntries([priority, size], "", "Custom fields");
    expect(
      initial.find((group) => group.label === "Custom fields")?.items,
    ).toMatchObject([{ opensSubject: "customField:size" }]);
    expect(
      rootFilterEntries([priority, size], "pri", "Custom fields")[0].items.map(
        (item) => item.label,
      ),
    ).toEqual(["Priority"]);

    const groups = rootFilterEntries([priority, size], "l", "Custom fields");
    const values = groups.flatMap((group) => group.items);
    expect(values.map((item) => [item.label, item.meta])).toEqual([
      ["Low", "Priority"],
      ["Large", "Size"],
    ]);

    values[0].toggle?.();
    expect(priority.onToggle).toHaveBeenCalledWith("low");
  });
});

it("lists one subject's values with their checked state and counts", () => {
  const counted = subject({
    options: [
      { value: "high", label: "High", count: 3 },
      { value: "low", label: "Low" },
    ],
  });
  const [group] = subjectFilterEntries(counted, "", (n) => `${n} tasks`);
  expect(
    group.items.map((item) => [item.label, item.checked, item.meta]),
  ).toEqual([
    ["High", true, "3 tasks"],
    ["Low", false, undefined],
  ]);
});
