import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { DuplicateProjectSection } from "./duplicate-project-section";

const mocks = vi.hoisted(() => ({ duplicate: vi.fn(), navigate: vi.fn() }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/lib/i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/fetchers/project/duplicate-project", () => ({
  duplicateProject: mocks.duplicate,
}));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: { id: "workspace", name: "Workspace" } }),
}));
vi.mock("@/hooks/mutations/project/use-create-project", () => ({
  default: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/queries/task/prefetch-board", () => ({
  prefetchBoard: vi.fn(),
}));
vi.mock("@/hooks/use-can-import", () => ({
  useCanImport: () => ({ canImport: false }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function openDialog(flushPendingSave: () => Promise<boolean>) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DuplicateProjectSection
        projectId="source"
        projectName="Original"
        flushPendingSave={flushPendingSave}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", {
      name: "settings:projectGeneral.duplicateAction",
    }),
  );
  return {
    input: screen.getByPlaceholderText(
      "common:modals.createProject.projectName",
    ),
    submit: screen.getByRole("button", {
      name: "settings:projectGeneral.duplicateAction",
    }),
  };
}

it("requires a different name and opens the duplicated project", async () => {
  mocks.duplicate.mockResolvedValue({ id: "copy" });
  const { input, submit } = openDialog(async () => true);

  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: "Original" } });
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: "original" } });
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: "New project" } });
  expect(screen.getByDisplayValue("NP")).toBeInTheDocument();
  fireEvent.click(submit);
  await waitFor(() =>
    expect(mocks.duplicate).toHaveBeenCalledWith("source", {
      name: "New project",
      slug: "NP",
      icon: "Layout",
    }),
  );
  await waitFor(() =>
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/dashboard/workspace/$workspaceId/project/$projectId/board",
      params: { workspaceId: "workspace", projectId: "copy" },
    }),
  );
});

it("does not duplicate when pending project settings cannot be saved", async () => {
  const flushPendingSave = vi.fn(async () => false);
  const { input, submit } = openDialog(flushPendingSave);
  fireEvent.change(input, { target: { value: "Copy" } });
  fireEvent.click(submit);
  await waitFor(() => expect(flushPendingSave).toHaveBeenCalled());
  expect(mocks.duplicate).not.toHaveBeenCalled();
});
