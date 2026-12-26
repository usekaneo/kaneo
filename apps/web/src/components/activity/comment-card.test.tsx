import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import CommentCard from "./comment-card";

afterEach(cleanup);

const mocks = vi.hoisted(() => ({
  user: null as { id: string } | null,
  deleteComment: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));

vi.mock("@/components/activity/comment-editor", () => ({
  default: ({ value }: { value: string }) => <div>{value}</div>,
}));

vi.mock("@/components/providers/auth-provider/hooks/use-auth", () => ({
  default: () => ({ user: mocks.user }),
}));

vi.mock("@/fetchers/comment/delete-comment", () => ({
  default: mocks.deleteComment,
}));

vi.mock("@/lib/toast", () => ({
  toast: { error: mocks.error, success: mocks.success },
}));

vi.mock("@/hooks/mutations/comment/use-update-comment", () => ({
  default: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string>) =>
      `${key}${values ? ` ${Object.values(values).join(" ")}` : ""}`,
  }),
}));

vi.mock("@/lib/format", () => ({
  formatRelativeTime: () => "2 hours ago",
  formatDateTime: () => "Apr 5, 2026, 11:38 AM",
}));

function renderCommentCard(externalSource?: string, importedBy?: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <CommentCard
        externalSource={externalSource}
        importedBy={importedBy}
        commentId="comment-1"
        taskId="task-1"
        content="Test comment"
        createdAt="2026-04-05T09:38:50.000Z"
        user={{
          id: "user-1",
          name: "Tin",
          email: "tin@example.com",
          image: null,
        }}
      />
    </QueryClientProvider>,
  );
}

describe("CommentCard", () => {
  afterEach(() => {
    mocks.user = null;
    vi.clearAllMocks();
  });

  it("shows the source and importer beside an imported author", () => {
    renderCommentCard("planka", "Actual Importer");
    expect(
      screen.getByText(/activity:comment.importedFrom Planka/),
    ).toBeVisible();
    expect(
      screen.getByText(/activity:comment.importedBy Actual Importer/),
    ).toBeVisible();
  });

  it("attributes a synced comment to GitHub without a manual importer", () => {
    renderCommentCard("github");
    expect(
      screen.getByText("activity:comment.importedFrom GitHub"),
    ).toBeVisible();
  });

  it("does not label ordinary comments as imports", () => {
    renderCommentCard();
    expect(
      screen.queryByText(/activity:comment.importedFrom/),
    ).not.toBeInTheDocument();
  });

  it("exposes the full timestamp to keyboard users", async () => {
    renderCommentCard();

    const trigger = screen.getByRole("button", {
      name: "Apr 5, 2026, 11:38 AM",
    });

    expect(screen.queryByText("Apr 5, 2026, 11:38 AM")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(trigger.tabIndex).toBeGreaterThanOrEqual(0);
    act(() => trigger.focus());
    expect(await screen.findByText("Apr 5, 2026, 11:38 AM")).toBeVisible();
  });

  it("only deletes after confirmation and allows cancellation", async () => {
    mocks.user = { id: "user-1" };
    mocks.deleteComment.mockResolvedValueOnce(undefined);
    renderCommentCard();

    fireEvent.click(
      screen.getByRole("button", { name: "common:actions.delete" }),
    );
    let dialog = await screen.findByRole("alertdialog");
    expect(mocks.deleteComment).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "common:actions.cancel" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(mocks.deleteComment).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "common:actions.delete" }),
    );
    dialog = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "common:actions.delete" }),
    );
    await waitFor(() =>
      expect(mocks.deleteComment).toHaveBeenCalledWith(
        { activityId: "comment-1" },
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(mocks.success).toHaveBeenCalledWith("activity:comment.deleted");
  });

  it("keeps the confirmation open and reports deletion errors", async () => {
    mocks.user = { id: "user-1" };
    mocks.deleteComment.mockRejectedValueOnce(new Error("network error"));
    renderCommentCard();

    fireEvent.click(
      screen.getByRole("button", { name: "common:actions.delete" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "common:actions.delete" }),
    );

    await waitFor(() =>
      expect(mocks.error).toHaveBeenCalledWith(
        "activity:comment.failedToDelete",
      ),
    );
    expect(screen.getByRole("alertdialog")).toBeVisible();
  });
});
