import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { getPublicTaskDescription } from "@/fetchers/task/get-description-pages";
import type Task from "@/types/task";
import { PublicTaskDetailModal } from "./task-detail-modal";

vi.mock("@/fetchers/task/get-description-pages", () => ({
  getPublicTaskDescription: vi.fn(),
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("./markdown-renderer", () => ({
  MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div>{children}</div> : null,
  DialogPopup: ({
    children,
    showCloseButton = true,
  }: {
    children: ReactNode;
    showCloseButton?: boolean;
  }) => (
    <div>
      {children}
      {showCloseButton && (
        <button type="button" aria-label="common:actions.close" />
      )}
    </div>
  ),
  DialogClose: ({
    children,
    ...props
  }: { children: ReactNode } & Record<string, unknown>) => (
    <button type="button" {...props}>
      {children}
    </button>
  ),
}));
const task: Task = {
  id: "task",
  projectId: "project",
  title: "Task",
  number: 1,
  description: null,
  descriptionDeferred: true,
  status: "",
  priority: null,
  startDate: null,
  dueDate: null,
  position: 0,
  createdAt: "2026-01-01T00:00:00Z",
  userId: null,
  assigneeId: null,
  assigneeName: null,
};
let client: QueryClient;
function modal(
  selected: Task | null,
  open = true,
  column?: ComponentProps<typeof PublicTaskDetailModal>["column"],
) {
  return (
    <QueryClientProvider client={client}>
      <PublicTaskDetailModal
        task={selected}
        column={column}
        projectSlug="PRJ"
        open={open}
        onOpenChange={() => {}}
      />
    </QueryClientProvider>
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  client.clear();
});

describe("public deferred task details", () => {
  it("uses the displayed workflow name for custom statuses", () => {
    render(
      modal({ ...task, descriptionDeferred: false, status: "review" }, true, {
        name: "Signed off",
        isFinal: true,
      }),
    );
    expect(screen.getByText("Signed off")).toBeInTheDocument();
  });

  it("shows a closed draft as closed and skips unusable resource links", () => {
    const pr = {
      id: "pr",
      taskId: task.id,
      integrationId: null,
      externalId: "123",
      resourceType: "pull_request",
      url: "https://github.com/kaneo/test/pull/123",
      title: "Fix caption",
      metadata: { state: "closed", draft: true },
    };
    render(
      modal({
        ...task,
        descriptionDeferred: false,
        externalLinks: [
          pr,
          { ...pr, id: "bad", url: "not a URL", title: "Invalid PR" },
          {
            ...pr,
            id: "bad-issue",
            resourceType: "issue",
            url: "not a URL",
            title: "Invalid issue",
          },
        ],
      }),
    );
    expect(screen.getByText("tasks:pr.closed")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("href", pr.url);
  });

  it("loads only when opened, shows loading, then renders the full description", async () => {
    let resolve!: (value: string) => void;
    vi.mocked(getPublicTaskDescription).mockReturnValue(
      new Promise<string>((done) => {
        resolve = done;
      }),
    );
    const view = render(modal(task, false));
    expect(getPublicTaskDescription).not.toHaveBeenCalled();
    view.rerender(modal(task));
    expect(screen.getByRole("status").textContent).toContain(
      "descriptionLoading",
    );
    resolve("Full deferred description");
    expect(await screen.findByText("Full deferred description")).toBeTruthy();
    expect(getPublicTaskDescription).toHaveBeenCalledWith(
      "project",
      "task",
      expect.any(AbortSignal),
    );
  });
  it("shows a retry on failure and does not display partial content as success", async () => {
    vi.mocked(getPublicTaskDescription)
      .mockRejectedValueOnce(new Error("changed"))
      .mockResolvedValueOnce("Current revision");
    render(modal(task));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByText("tasks:descriptionRetry"));
    expect(await screen.findByText("Current revision")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
  it("renders ordinary descriptions without requesting chunks", () => {
    render(
      modal({ ...task, descriptionDeferred: false, description: "Small text" }),
    );
    expect(screen.getByText("Small text")).toBeTruthy();
    expect(getPublicTaskDescription).not.toHaveBeenCalled();
  });
  it("renders a single close button", () => {
    render(
      modal({ ...task, descriptionDeferred: false, description: "Small text" }),
    );
    expect(
      screen.getAllByRole("button", { name: "common:actions.close" }),
    ).toHaveLength(1);
  });
});
