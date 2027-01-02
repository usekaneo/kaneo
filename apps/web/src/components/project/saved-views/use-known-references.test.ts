import { renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import type { ProjectWithTasks } from "@/types/project";
import { useKnownReferences } from "./use-known-references";

const queries = vi.hoisted(() => ({
  users: { data: undefined as unknown, isPending: false },
  labels: { data: undefined as unknown, isPending: false },
  fields: { data: undefined as unknown, isPending: false },
}));

vi.mock(
  "@/hooks/queries/workspace-users/use-get-active-workspace-users",
  () => ({
    useGetActiveWorkspaceUsers: () => queries.users,
  }),
);
vi.mock("@/hooks/queries/label/use-get-labels-by-workspace", () => ({
  default: () => queries.labels,
}));
vi.mock(
  "@/hooks/queries/custom-field/use-get-custom-fields-by-project",
  () => ({
    default: () => queries.fields,
  }),
);

const project = { columns: [] } as unknown as ProjectWithTasks;
const isReady = (board?: ProjectWithTasks) =>
  renderHook(() => useKnownReferences("project", "workspace", board)).result
    .current.ready;

beforeEach(() => {
  queries.users = { data: { members: [] }, isPending: false };
  queries.labels = { data: [], isPending: false };
  queries.fields = { data: [], isPending: false };
});

it("is ready once the board and every list have loaded", () => {
  expect(isReady(project)).toBe(true);
  expect(isReady(undefined)).toBe(false);
});

it.each(["users", "labels", "fields"] as const)("waits for %s", (name) => {
  queries[name] = { data: undefined, isPending: true };
  expect(isReady(project)).toBe(false);
});

it("does not stay blocked when a list fails to load", () => {
  queries.labels = { data: undefined, isPending: false };
  expect(isReady(project)).toBe(true);
});

it("keeps former members who are still on a task, in any position", () => {
  const person = (id: string) => ({ id, name: id, image: null });
  const board = {
    columns: [
      {
        id: "to-do",
        tasks: [
          { userId: "first", assignees: [person("first"), person("second")] },
        ],
      },
    ],
  } as unknown as ProjectWithTasks;
  const { known } = renderHook(() =>
    useKnownReferences("project", "workspace", board),
  ).result.current;
  expect([...(known.assignees ?? [])]).toEqual([
    "unassigned",
    "first",
    "second",
  ]);
});
