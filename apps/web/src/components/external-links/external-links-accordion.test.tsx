import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import createExternalLink from "@/fetchers/external-link/create-external-link";
import deleteExternalLink from "@/fetchers/external-link/delete-external-link";
import { toast } from "@/lib/toast";
import type { ExternalLink } from "@/types/external-link";
import { ExternalLinksAccordion } from "./external-links-accordion";

vi.mock("@/fetchers/external-link/delete-external-link", () => ({
  default: vi.fn(),
}));

const canUpdateTasks = vi.fn(() => true);
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({ canUpdateTasks }),
}));
vi.mock("@/fetchers/external-link/create-external-link", () => ({
  default: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: vi.fn() },
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  canUpdateTasks.mockReturnValue(true);
});
afterEach(cleanup);

function renderResources(externalLinks: ExternalLink[] = []) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <ExternalLinksAccordion taskId="task-1" externalLinks={externalLinks} />
    </QueryClientProvider>,
  );
  return invalidate;
}

describe("manual task resources", () => {
  it("clears canceled values before reopening the form", async () => {
    renderResources();
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:externalLinks.addResource",
      }),
    );
    fireEvent.change(
      await screen.findByLabelText("settings:externalLinks.url"),
      {
        target: { value: "https://example.com/canceled" },
      },
    );
    fireEvent.change(
      screen.getByLabelText("settings:externalLinks.titleOptional"),
      {
        target: { value: "Canceled title" },
      },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "settings:externalLinks.cancel" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:externalLinks.addResource",
      }),
    );
    expect(
      await screen.findByLabelText("settings:externalLinks.url"),
    ).toHaveValue("");
    expect(
      screen.getByLabelText("settings:externalLinks.titleOptional"),
    ).toHaveValue("");
  });

  it("keeps failed input and refreshes the task after a successful retry", async () => {
    vi.mocked(createExternalLink)
      .mockRejectedValueOnce(new Error("request rejected"))
      .mockResolvedValueOnce(
        {} as Awaited<ReturnType<typeof createExternalLink>>,
      );
    const invalidate = renderResources();
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:externalLinks.addResource",
      }),
    );
    const input = await screen.findByLabelText("settings:externalLinks.url");
    fireEvent.change(input, {
      target: { value: "https://example.com/resource" },
    });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("common:error.messages.unknown"),
    );
    const dialog = within(screen.getByRole("dialog"));
    const retry = await dialog.findByRole("button", {
      name: "settings:externalLinks.addResource",
    });
    expect(input).toHaveValue("https://example.com/resource");
    expect(invalidate).not.toHaveBeenCalled();

    fireEvent.click(retry);
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["external-links", "task-1"],
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

const manualLink: ExternalLink = {
  id: "link-1",
  taskId: "task-1",
  integrationId: null,
  resourceType: "url",
  externalId: "https://example.com/design",
  url: "https://example.com/design",
  title: "Design",
  metadata: null,
};

describe("Tangled resources", () => {
  it("keeps a Tangled branch visible when another provider has a pull request", () => {
    renderResources([
      {
        ...manualLink,
        id: "tangled-branch",
        integrationId: "tangled-1",
        integration: { id: "tangled-1", type: "tangled" },
        resourceType: "branch",
        title: "KAN-12",
        url: "https://tangled.org/owner/repo/tree/KAN-12",
      },
      {
        ...manualLink,
        id: "github-pr",
        integrationId: "github-1",
        integration: { id: "github-1", type: "github" },
        resourceType: "pull_request",
        title: "PR 42",
        metadata: { state: "closed", merged: true },
      },
    ]);
    expect(screen.getByText("tasks:pr.merged")).toBeVisible();
    expect(screen.getByRole("link", { name: /KAN-12/ })).toHaveAttribute(
      "href",
      "https://tangled.org/owner/repo/tree/KAN-12",
    );
  });
});

describe("removing manual resources", () => {
  it("removes a manual link and refreshes its task's resource list", async () => {
    vi.mocked(deleteExternalLink).mockResolvedValue({ id: "link-1" });
    const invalidate = renderResources([manualLink]);
    fireEvent.click(
      screen.getByRole("button", { name: "settings:externalLinks.remove" }),
    );
    await waitFor(() =>
      expect(deleteExternalLink).toHaveBeenCalledWith(
        { taskId: "task-1", id: "link-1" },
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["external-links", "task-1"],
      }),
    );
  });

  it("does not offer removal for provider-managed links or viewers", () => {
    renderResources([
      { ...manualLink, integrationId: "github-1" },
      { ...manualLink, id: "issue-1", resourceType: "issue" },
    ]);
    expect(
      screen.queryByRole("button", { name: "settings:externalLinks.remove" }),
    ).toBeNull();
    cleanup();
    canUpdateTasks.mockReturnValue(false);
    renderResources([manualLink]);
    expect(
      screen.queryByRole("button", {
        name: "settings:externalLinks.addResource",
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "settings:externalLinks.remove" }),
    ).toBeNull();
  });

  it("keeps a failed removal visible and reports the error", async () => {
    vi.mocked(deleteExternalLink).mockRejectedValue(new Error("failed"));
    const url = "obsidian://open?vault=Agents&file=Notes";
    const invalidate = renderResources([{ ...manualLink, url }]);
    fireEvent.click(
      screen.getByRole("button", { name: "settings:externalLinks.remove" }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "settings:externalLinks.removeError",
      ),
    );
    expect(
      screen.getByRole("link", { name: /Design.*obsidian/ }),
    ).toHaveAttribute("href", url);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
