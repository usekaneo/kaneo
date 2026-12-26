import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import AssigneeQuickFilter from "./assignee-quick-filter";
import { QUICK_FILTER_LIMIT } from "./quick-filter-members";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      options?.count === undefined ? key : `${key}:${options.count}`,
  }),
}));

afterEach(cleanup);

const members = Array.from({ length: QUICK_FILTER_LIMIT + 2 }, (_, i) => ({
  userId: `u${i}`,
  user: { name: `User ${i}` },
}));

it("toggles a person on and off and marks the selection", () => {
  const onToggle = vi.fn();
  const { rerender } = render(
    <AssigneeQuickFilter
      members={[...members].reverse()}
      currentUserId="u2"
      selected={[]}
      onToggle={onToggle}
    />,
  );
  const people = screen.getAllByRole("button", { name: /^User / });
  expect(people[0]).toHaveAccessibleName("User 2");
  expect(people[1]).toHaveAccessibleName("User 0");
  expect(people[2]).toHaveAccessibleName("User 1");
  const person = people[2];
  expect(person).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(person);
  expect(onToggle).toHaveBeenCalledExactlyOnceWith("u1");

  rerender(
    <AssigneeQuickFilter
      members={members}
      currentUserId="u2"
      selected={["u1"]}
      onToggle={onToggle}
    />,
  );
  expect(screen.getByRole("button", { name: "User 1" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "User 1" }));
  expect(onToggle).toHaveBeenCalledTimes(2);
  expect(onToggle).toHaveBeenLastCalledWith("u1");
});

it("keeps the rest reachable behind a +N popover", async () => {
  const onToggle = vi.fn();
  const { rerender } = render(
    <AssigneeQuickFilter members={members} selected={[]} onToggle={onToggle} />,
  );
  expect(
    screen.getByRole("button", { name: "tasks:boardFilters.unassigned" }),
  ).toBeInTheDocument();
  const last = `User ${QUICK_FILTER_LIMIT + 1}`;
  expect(screen.queryByRole("button", { name: last })).toBeNull();

  fireEvent.click(
    screen.getByRole("button", { name: "tasks:boardFilters.moreMembers:2" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: last }));
  const id = `u${QUICK_FILTER_LIMIT + 1}`;
  expect(onToggle).toHaveBeenCalledExactlyOnceWith(id);

  rerender(
    <AssigneeQuickFilter
      members={members}
      selected={[id]}
      onToggle={onToggle}
    />,
  );
  expect(screen.getByRole("button", { name: last })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("button", { name: "User 0" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "tasks:boardFilters.moreMembers:1" }),
  ).toBeInTheDocument();
});
