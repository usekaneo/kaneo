import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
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
  it("shows inline text, the workflow name and one close button", async () => {
    render(
      modal(
        {
          ...task,
          descriptionDeferred: false,
          description: "Small text",
          status: "review",
        },
        true,
        {
          name: "Signed off",
          isFinal: true,
        },
      ),
    );
    expect(await screen.findByText("Signed off")).toBeVisible();
    expect(screen.getByText("Small text")).toBeVisible();
    expect(getPublicTaskDescription).not.toHaveBeenCalled();
    expect(screen.getByRole("button")).toHaveAccessibleName(
      "common:actions.close",
    );
  });

  it("shows a closed draft as closed and skips unusable resource links", async () => {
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
    expect(await screen.findByText("tasks:pr.closed")).toBeVisible();
    expect(screen.getByRole("link")).toHaveAttribute("href", pr.url);
  });

  it("loads only when opened and retries a failed description", async () => {
    let fail!: (reason: Error) => void;
    vi.mocked(getPublicTaskDescription)
      .mockReturnValueOnce(
        new Promise<string>((_, reject) => {
          fail = reject;
        }),
      )
      .mockResolvedValueOnce("Current revision");
    const view = render(modal(task, false));
    expect(getPublicTaskDescription).not.toHaveBeenCalled();
    view.rerender(modal(task));
    await screen.findByRole("status");
    expect(getPublicTaskDescription).toHaveBeenCalledWith(
      "project",
      "task",
      expect.any(AbortSignal),
    );
    fail(new Error("changed"));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByText("tasks:descriptionRetry"));
    expect(await screen.findByText("Current revision")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
