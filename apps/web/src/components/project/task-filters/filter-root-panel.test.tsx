import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { FilterRootPanel } from "./filter-root-panel";
import type { FilterSubject } from "./filter-subject";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const subject = (id: string, label: string, option: string): FilterSubject => ({
  id,
  label,
  icon: null,
  kind: "core",
  operators: { positive: "is any of", negative: "is none of" },
  options: [{ value: option, label: option }],
  selected: [],
  negated: false,
  onToggle: vi.fn(),
  onNegate: vi.fn(),
  onClear: vi.fn(),
  emptyLabel: "None",
});

const subjects = [
  subject("labels", "Labels", "Bug"),
  subject("assignee", "Assignee", "Alice"),
];

const row = (label: string) =>
  screen.getByText(label).closest<HTMLElement>("[data-entry]") as HTMLElement;

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

const openLabelsSubmenu = (x = 0) => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect({ x, y: 0, width: 200, height: 300 }),
  );
  render(<FilterRootPanel subjects={subjects} />);
  fireEvent.pointerMove(row("Labels"), { clientX: 300, clientY: 20 });
  fireEvent.pointerEnter(row("Labels"));
  advance(120);
  expect(screen.getByText("Bug")).toBeInTheDocument();
};

it("keeps the submenu open while the pointer crosses a sibling toward it", () => {
  openLabelsSubmenu();

  fireEvent.pointerEnter(row("Assignee"));
  fireEvent.pointerMove(row("Assignee"), { clientX: 280, clientY: 40 });
  advance(120);
  expect(screen.getByText("Bug")).toBeInTheDocument();

  const submenu = screen
    .getByText("Bug")
    .closest<HTMLElement>("[data-slot=popover-popup]") as HTMLElement;
  fireEvent.pointerEnter(submenu);
  advance(1000);
  expect(screen.getByText("Bug")).toBeInTheDocument();
  expect(screen.queryByText("Alice")).not.toBeInTheDocument();
});

it("waits for the pointer to stop when the submenu flips to the right", () => {
  openLabelsSubmenu(400);

  fireEvent.pointerEnter(row("Assignee"));
  fireEvent.pointerMove(row("Assignee"), { clientX: 320, clientY: 40 });
  advance(120);
  expect(screen.getByText("Bug")).toBeInTheDocument();
  advance(120);
  expect(screen.getByText("Alice")).toBeInTheDocument();
  expect(screen.queryByText("Bug")).not.toBeInTheDocument();
});

it("switches right away when the pointer moves away from the submenu", () => {
  openLabelsSubmenu();

  fireEvent.pointerEnter(row("Assignee"));
  fireEvent.pointerMove(row("Assignee"), { clientX: 320, clientY: 40 });
  advance(120);
  expect(screen.getByText("Alice")).toBeInTheDocument();
});

it("still opens the highlighted submenu right away with ArrowRight", () => {
  render(<FilterRootPanel subjects={subjects} />);
  const input = screen.getByRole("combobox");
  input.focus();

  // Labels is highlighted first, so ArrowDown moves to Assignee.
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "ArrowRight" });
  expect(screen.getByText("Alice")).toBeInTheDocument();
  expect(screen.queryByText("Bug")).not.toBeInTheDocument();
});

it("searches core and custom values and toggles only the matching subject", () => {
  const size: FilterSubject = {
    ...subject("customField:size", "Size", "Large"),
    kind: "customField",
  };
  const priority = subject("priority", "Priority", "Low");
  render(<FilterRootPanel subjects={[priority, size]} />);
  expect(screen.getByText("tasks:common.customFields")).toBeVisible();

  fireEvent.change(screen.getByRole("combobox"), { target: { value: " L " } });
  expect(row("Low")).toHaveTextContent("Priority");
  expect(row("Large")).toHaveTextContent("Size");
  fireEvent.click(row("Large"));
  expect(size.onToggle).toHaveBeenCalledWith("Large");
  expect(priority.onToggle).not.toHaveBeenCalled();
});
