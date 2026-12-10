import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import MentionList, { type MentionListRef } from "./mention-list";

const members = [
  { id: "1", label: "Alice Anders" },
  { id: "2", label: "Bob Brown" },
  { id: "3", label: "Carol Chen" },
];

const scrollIntoView = vi.fn();

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  cleanup();
  scrollIntoView.mockReset();
});

function renderList() {
  const ref = createRef<MentionListRef>();
  render(<MentionList ref={ref} items={members} command={vi.fn()} />);
  const press = (key: string) =>
    act(() => {
      ref.current?.onKeyDown({ event: new KeyboardEvent("keydown", { key }) });
    });
  return { press };
}

const option = (name: string) =>
  screen.getByRole("button", { name: new RegExp(name) });

it("scrolls the keyboard selection into view, wrapping at both ends", () => {
  const { press } = renderList();

  press("ArrowDown");
  expect(option("Bob Brown")).toHaveClass("is-active");
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(option("Bob Brown"));

  press("ArrowUp");
  press("ArrowUp");
  expect(option("Carol Chen")).toHaveClass("is-active");
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(option("Carol Chen"));
  expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });
});

it("does not scroll the list when the pointer selects an item", () => {
  renderList();

  fireEvent.mouseEnter(option("Carol Chen"));

  expect(option("Carol Chen")).toHaveClass("is-active");
  expect(scrollIntoView).not.toHaveBeenCalled();
});

it("returns the selected result into view when the item list changes", () => {
  const command = vi.fn();
  const { rerender } = render(
    <MentionList items={members} command={command} />,
  );
  const list = option("Alice Anders").parentElement!;
  list.scrollTop = 100;

  rerender(<MentionList items={members.slice(0, 2)} command={command} />);

  expect(option("Alice Anders")).toHaveClass("is-active");
  expect(list.scrollTop).toBe(0);
});
