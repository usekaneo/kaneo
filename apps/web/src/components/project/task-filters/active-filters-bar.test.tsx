import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { operatorLabels } from "./operator-labels";
import { ActiveFiltersBar } from "./active-filters-bar";
import type { FilterSubject } from "./filter-subject";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options?.name ? `${key}:${options.name}` : key,
  }),
}));

afterEach(cleanup);

const subject = (overrides: Partial<FilterSubject>): FilterSubject => ({
  id: "priority",
  label: "Priority",
  icon: null,
  kind: "core",
  operators: operatorLabels(
    "is",
    overrides.selected?.length ?? 0,
    (key) => key,
  ),
  options: [
    { value: "high", label: "High" },
    { value: "low", label: "Low" },
  ],
  selected: [],
  negated: false,
  onToggle: vi.fn(),
  onNegate: vi.fn(),
  onClear: vi.fn(),
  emptyLabel: "None",
  ...overrides,
});

it("keeps Clear all visible when active filters have no visible chip", () => {
  const onClearAll = vi.fn();
  render(
    <ActiveFiltersBar
      subjects={[subject({})]}
      hasActiveFilters
      onClear={onClearAll}
    />,
  );

  expect(
    screen.queryByRole("button", {
      name: "tasks:filterBar.removeFilter:Priority",
    }),
  ).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", { name: "common:actions.clearAll" }),
  );
  expect(onClearAll).toHaveBeenCalledOnce();
});

it("keeps an exclusion removable while custom field values load or fail", () => {
  const filter = subject({
    id: "customField:priority",
    kind: "customField",
    selected: ["high", "low"],
    negated: true,
  });
  const props = {
    subjects: [filter],
    hasActiveFilters: true,
    onClear: vi.fn(),
  };
  const retry = vi.fn();
  const { rerender } = render(
    <ActiveFiltersBar
      {...props}
      customFieldValues={{
        hasData: false,
        isLoading: true,
        isError: false,
        retry,
      }}
    />,
  );
  expect(screen.getByRole("status")).toBeVisible();
  expect(
    screen.getByRole("button", {
      name: "tasks:boardFilters.operators.isNoneOf",
    }),
  ).toBeVisible();

  rerender(
    <ActiveFiltersBar
      {...props}
      customFieldValues={{
        hasData: false,
        isLoading: false,
        isError: true,
        retry,
      }}
    />,
  );
  expect(screen.getByRole("alert")).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", { name: "common:error.tryAgain" }),
  );
  expect(retry).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "High, Low" })).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", {
      name: "tasks:filterBar.removeFilter:Priority",
    }),
  );
  expect(filter.onClear).toHaveBeenCalledOnce();
  expect(props.onClear).not.toHaveBeenCalled();
});

it("edits an exact date from an active chip and closes the popup", async () => {
  const onDateApply = vi.fn();
  render(
    <ActiveFiltersBar
      subjects={[
        subject({
          id: "startDate",
          label: "Start date",
          selected: ["exact:2026-10-15"],
          options: [{ value: "exact:2026-10-15", label: "On Oct 15, 2026" }],
          onDateApply,
        }),
      ]}
      hasActiveFilters
      onClear={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "On Oct 15, 2026" }));
  fireEvent.click(
    await screen.findByRole("button", { name: /October 20th, 2026/ }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "tasks:dateFilter.apply" }),
  );
  expect(onDateApply).toHaveBeenCalledWith("exact:2026-10-20");
  await waitFor(() =>
    expect(screen.queryByRole("grid")).not.toBeInTheDocument(),
  );
});
