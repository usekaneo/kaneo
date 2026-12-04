import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { UpdateProjectRequest } from "@/fetchers/project/update-project";
import { Route } from "@/routes/_layout/_authenticated/dashboard/settings/projects/$projectId/general";

const updateProject = vi.hoisted(() => vi.fn());

const projectA = {
  id: "a",
  name: "Project A",
  slug: "A",
  description: "Description A",
  icon: "Layout",
  isPublic: false,
};
const projectB = {
  ...projectA,
  id: "b",
  name: "Project B",
  slug: "B",
  description: "Description B",
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/queries/task/use-get-tasks", () => ({
  useGetTasks: (id: string) => ({
    data: id === projectA.id ? projectA : projectB,
  }),
}));
vi.mock("@/hooks/queries/workspace/use-active-workspace", () => ({
  default: () => ({ data: { id: "workspace" } }),
}));
vi.mock("@/hooks/use-workspace-permission", () => ({
  useWorkspacePermission: () => ({
    canUpdateProjects: () => true,
    canDeleteProjects: () => false,
  }),
}));
vi.mock("@/hooks/mutations/project/use-update-project", () => ({
  default: () => ({ mutateAsync: updateProject }),
}));
vi.mock("./project-background-row", () => ({
  ProjectBackgroundRow: () => null,
}));
vi.mock("./project-tasks-section", () => ({ ProjectTasksSection: () => null }));
vi.mock("./project-danger-zone", () => ({ ProjectDangerZone: () => null }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps an in-flight save and queued edits with their project after navigation", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("scrollTo", () => {});
  let finishFirstSave!: (value: typeof projectA) => void;
  const firstSave = new Promise<typeof projectA>((resolve) => {
    finishFirstSave = resolve;
  });
  updateProject
    .mockImplementation(async (data: UpdateProjectRequest) => ({
      ...(data.id === projectA.id ? projectA : projectB),
      ...data,
    }))
    .mockReturnValueOnce(firstSave);

  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "/dashboard/settings/projects/$projectId/general",
    component: Route.options.component,
    remountDeps: Route.options.remountDeps,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({
      initialEntries: ["/dashboard/settings/projects/a/general"],
    }),
  });
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await act(() => router.load());

  const nameInput = () =>
    screen.getByPlaceholderText(
      "settings:projectGeneral.projectNamePlaceholder",
    );
  const descriptionInput = () =>
    screen.getByPlaceholderText(
      "settings:projectGeneral.descriptionPlaceholder",
    );

  fireEvent.change(nameInput(), { target: { value: "Renamed A" } });
  await act(() => vi.advanceTimersByTimeAsync(800));
  expect(updateProject).toHaveBeenCalledTimes(1);
  expect(updateProject).toHaveBeenLastCalledWith({
    ...projectA,
    name: "Renamed A",
  });
  fireEvent.change(descriptionInput(), { target: { value: "Edited A" } });

  await act(() =>
    router.navigate({
      to: "/dashboard/settings/projects/$projectId/general",
      params: { projectId: projectB.id },
    }),
  );
  expect(nameInput()).toHaveValue(projectB.name);
  expect(descriptionInput()).toHaveValue(projectB.description);
  fireEvent.change(descriptionInput(), { target: { value: "Edited B" } });
  await act(() => vi.advanceTimersByTimeAsync(800));

  await act(async () => {
    finishFirstSave({ ...projectA, name: "Renamed A" });
    await vi.advanceTimersByTimeAsync(800);
  });

  expect(updateProject.mock.calls).toEqual([
    [{ ...projectA, name: "Renamed A" }],
    [{ ...projectB, description: "Edited B" }],
    [{ ...projectA, name: "Renamed A", description: "Edited A" }],
  ]);
  expect(nameInput()).toHaveValue(projectB.name);
  expect(descriptionInput()).toHaveValue("Edited B");
});
