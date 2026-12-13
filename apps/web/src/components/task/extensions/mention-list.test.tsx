import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createRef } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import MentionList, { type MentionListRef } from "./mention-list";

const members = [
  { id: "1", label: "Alice Anders" },
  { id: "2", label: "Bob Brown" },
  { id: "3", label: "Carol Chen" },
];

afterEach(cleanup);

function renderList() {
  const ref = createRef<MentionListRef>();
  const command = vi.fn();
  const { rerender } = render(
    <MentionList ref={ref} items={members} command={command} />,
  );
  const scrollIntoView = vi.fn();
  for (const button of screen.getAllByRole("button")) {
    button.scrollIntoView = scrollIntoView;
  }
  const press = (key: string) =>
    act(() => {
      ref.current?.onKeyDown({ event: new KeyboardEvent("keydown", { key }) });
    });
  return { press, scrollIntoView, command, rerender, ref };
}

const option = (name: string) =>
  screen.getByRole("button", { name: new RegExp(name) });

it("scrolls the keyboard selection into view, wrapping at both ends", () => {
  const { press, scrollIntoView } = renderList();

  press("ArrowDown");
  expect(option("Bob Brown")).toHaveClass("is-active");
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(option("Bob Brown"));

  press("ArrowUp");
  press("ArrowUp");
  expect(option("Carol Chen")).toHaveClass("is-active");
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(option("Carol Chen"));
  expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });

  press("ArrowDown");
  expect(option("Alice Anders")).toHaveClass("is-active");
  expect(scrollIntoView.mock.contexts.at(-1)).toBe(option("Alice Anders"));
});

it("does not scroll the list when the pointer selects an item", () => {
  const { scrollIntoView } = renderList();

  fireEvent.mouseEnter(option("Carol Chen"));

  expect(option("Carol Chen")).toHaveClass("is-active");
  expect(scrollIntoView).not.toHaveBeenCalled();
});

it("resets selection and scroll position when results change", () => {
  const { press, command, rerender, ref } = renderList();
  press("ArrowDown");
  const list = option("Alice Anders").parentElement!;
  list.scrollTop = 100;

  rerender(
    <MentionList ref={ref} items={members.slice(0, 2)} command={command} />,
  );

  expect(option("Alice Anders")).toHaveClass("is-active");
  expect(list.scrollTop).toBe(0);
  press("Enter");
  expect(command).toHaveBeenCalledWith(members[0]);
});
