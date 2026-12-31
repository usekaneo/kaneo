import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { ArchivedProjects } from "./archived-projects";

const { getProjects, archiveProject, toast } = vi.hoisted(() => ({
  getProjects: vi.fn(),
  archiveProject: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/fetchers/project/get-projects", () => ({ default: getProjects }));
vi.mock("@/fetchers/project/archive-project", () => ({
  default: archiveProject,
}));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    params,
  }: PropsWithChildren<{ params: { projectId: string } }>) => (
    <a href={`/board/${params.projectId}`}>{children}</a>
  ),
}));

const active = { id: "active", name: "Live", archivedAt: null };
const archived = { id: "past", name: "Website", archivedAt: "2026-01-02" };
let client: QueryClient;

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnMount: false } },
  });
  getProjects.mockResolvedValue([active, archived]);
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.resetAllMocks();
});

function mount(canRestore: boolean) {
  render(
    <QueryClientProvider client={client}>
      <ArchivedProjects workspaceId="workspace" canRestore={canRestore} />
    </QueryClientProvider>,
  );
}

it("refreshes a previously empty archive and lets readers open only archived boards", async () => {
  client.setQueryData(
    ["projects", "workspace", "including-archived"],
    [active],
  );
  mount(false);
  expect(await screen.findByRole("link", { name: "Website" })).toHaveAttribute(
    "href",
    "/board/past",
  );
  expect(getProjects).toHaveBeenCalledWith({
    workspaceId: "workspace",
    includeArchived: "true",
  });
  expect(screen.queryByText("Live")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

it("leaves a conflicting project available for retry and removes it on successful restore", async () => {
  archiveProject
    .mockRejectedValueOnce(new Error("Key already in use"))
    .mockResolvedValueOnce({ workspaceId: "workspace" });
  mount(true);
  const button = await screen.findByRole("button", { name: /Website/ });
  fireEvent.click(button);
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith("Key already in use"),
  );
  expect(archiveProject.mock.calls[0][0]).toEqual({
    id: "past",
    action: "unarchive",
  });
  expect(toast.success).not.toHaveBeenCalled();
  getProjects.mockResolvedValue([active]);
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  expect(
    await screen.findByText("workspace:projects.noArchived"),
  ).toBeVisible();
  expect(toast.success).toHaveBeenCalledWith("workspace:projects.restored");
});
