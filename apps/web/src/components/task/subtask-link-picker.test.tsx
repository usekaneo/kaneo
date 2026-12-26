import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { SubtaskLinkPicker } from "./subtask-link-picker";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  close: vi.fn(),
  search: vi.fn(),
  relations: vi.fn(),
  error: vi.fn(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/use-debounced-value", () => ({
  useDebouncedValue: (value: string) => value,
}));
vi.mock("@/hooks/queries/search/use-global-search", () => ({
  default: (params: unknown) => mocks.search(params),
}));
vi.mock("@/hooks/queries/task-relation/use-get-task-relations", () => ({
  default: () => mocks.relations(),
}));
vi.mock("@/hooks/mutations/task-relation/use-create-task-relation", () => ({
  default: () => ({ mutateAsync: mocks.create, isPending: false }),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: mocks.error } }));

beforeEach(() => {
  mocks.create.mockResolvedValue({});
  mocks.relations.mockReturnValue({
    data: [],
    isPending: false,
    isError: false,
  });
  mocks.search.mockReturnValue({
    data: {
      results: [
        {
          type: "task",
          id: "candidate",
          title: "Existing task",
          projectSlug: "TEST",
          taskNumber: 2,
        },
        { type: "task", id: "current", title: "Current task" },
        { type: "task", id: "linked", title: "Linked task" },
      ],
    },
    isFetching: false,
    isError: false,
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function openPicker(direction: "parent" | "child") {
  render(
    <SubtaskLinkPicker
      taskId="current"
      workspaceId="workspace"
      direction={direction}
      onClose={mocks.close}
    />,
  );
  fireEvent.change(
    screen.getByPlaceholderText("tasks:subtasks.searchPlaceholder"),
    { target: { value: "task" } },
  );
}

describe("SubtaskLinkPicker", () => {
  it("links a parent by click", async () => {
    openPicker("parent");
    fireEvent.click(await screen.findByText("Existing task"));
    await waitFor(() => expect(mocks.close).toHaveBeenCalledOnce());
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith({
      sourceTaskId: "candidate",
      targetTaskId: "current",
      relationType: "subtask",
      confirmExisting: true,
    });
  });

  it("excludes self and linked tasks, then links a child by keyboard", async () => {
    mocks.relations.mockReturnValue({
      data: [
        {
          relationType: "subtask",
          sourceTaskId: "linked",
          targetTaskId: "current",
        },
      ],
      isPending: false,
    });
    openPicker("child");
    expect(screen.queryByText("Current task")).toBeNull();
    expect(screen.queryByText("Linked task")).toBeNull();
    const input = screen.getByPlaceholderText(
      "tasks:subtasks.searchPlaceholder",
    );
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(mocks.close).toHaveBeenCalledOnce());
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith({
      sourceTaskId: "current",
      targetTaskId: "candidate",
      relationType: "subtask",
      confirmExisting: true,
    });
  });

  it("reports failed links and leaves the picker open", async () => {
    mocks.create.mockRejectedValue(new Error("Circular hierarchy"));
    openPicker("parent");
    fireEvent.click(await screen.findByText("Existing task"));
    await waitFor(() =>
      expect(mocks.error).toHaveBeenCalledWith("Circular hierarchy"),
    );
    expect(mocks.close).not.toHaveBeenCalled();
  });

  it("shows failed searches instead of an empty success state", () => {
    mocks.search.mockReturnValue({ isError: true, isFetching: false });
    openPicker("parent");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "tasks:subtasks.searchError",
    );
  });
});
