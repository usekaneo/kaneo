import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { useTaskCardFields } from "@/components/custom-fields/use-task-card-fields";
import { useProjectTaskView } from "@/components/project/toolbar/use-project-task-view";
import {
  rootFilterEntries,
  subjectFilterEntries,
} from "@/components/project/task-filters/filter-entries";
import getCustomFieldFilterValues from "@/fetchers/custom-field/get-custom-field-filter-values";
import getCustomFieldValuesByProject from "@/fetchers/custom-field/get-custom-field-values-by-project";
import setCustomFieldValue from "@/fetchers/custom-field/set-custom-field-value";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import useSetCustomFieldValue from "./mutations/custom-field/use-set-custom-field-value";
import { createProjectReads } from "./project-reads";
import { useTaskFiltersWithLabelsSupport } from "./use-task-filters-with-labels-support";

vi.mock("@/fetchers/custom-field/get-custom-field-filter-values");
vi.mock("@/fetchers/custom-field/get-custom-field-values-by-project");
vi.mock("@/fetchers/custom-field/set-custom-field-value");
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en-US", resolvedLanguage: "en-US" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

type ProjectValue = Awaited<
  ReturnType<typeof getCustomFieldValuesByProject>
>[number];

const value: ProjectValue = {
  id: "value-1",
  taskId: "unopened-task",
  fieldId: "size",
  value: "L",
  fieldName: "Size",
  fieldPosition: 0,
  fieldType: "dropdown",
  fieldOptions: ["S", "L"],
};
const task: Task = {
  id: value.taskId,
  title: "Unopened task",
  projectId: "project-1",
  number: 1,
  description: null,
  status: "to-do",
  priority: "high",
  position: 0,
  createdAt: "2026-10-01T00:00:00Z",
  startDate: null,
  dueDate: null,
  userId: null,
  assigneeId: null,
  assigneeName: null,
  labels: [],
};

function setup() {
  const client = new QueryClient({
    // Each test owns its client, so there's no need to schedule cache eviction.
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

beforeEach(() => {
  window.localStorage.clear();
  vi.resetAllMocks();
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function saveFilter(negated = false) {
  window.localStorage.setItem(
    "kaneo:board-filters:project-1",
    JSON.stringify({
      customFields: { size: ["L"] },
      priority: ["high"],
      negated: negated ? ["customField:size"] : null,
    }),
  );
}

describe("custom-field filters with project queries", () => {
  it("does not fetch project values when no custom-field filter is active", () => {
    const { wrapper } = setup();
    const { result } = renderHook(
      () => useTaskFiltersWithLabelsSupport(null, "project-1"),
      { wrapper },
    );
    expect(result.current.filterTasks([task])).toEqual([task]);
    expect(result.current.customFieldValues.isLoading).toBe(false);
    expect(getCustomFieldValuesByProject).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "waits for values of unopened tasks with negation=%s and shares the card request",
    async (negated) => {
      saveFilter(negated);
      const { client, wrapper } = setup();
      let resolve!: (values: ProjectValue[]) => void;
      const pending = new Promise<ProjectValue[]>((done) => {
        resolve = done;
      });
      vi.mocked(getCustomFieldValuesByProject).mockReturnValue(pending);
      const { result } = renderHook(
        () => {
          const filters = useTaskFiltersWithLabelsSupport(null, "project-1");
          useTaskCardFields("project-1", task.id);
          return filters;
        },
        { wrapper },
      );

      expect(result.current.customFieldValues.isLoading).toBe(true);
      expect(result.current.filterTasks([task])).toEqual([task]);
      expect(
        result.current.filterTasks([{ ...task, priority: "low" }]),
      ).toEqual([]);
      expect(result.current.filters.customFields).toEqual({ size: ["L"] });
      expect(getCustomFieldValuesByProject).toHaveBeenCalledTimes(1);
      expect(
        client.getQueryData(["custom-field-values", task.id]),
      ).toBeUndefined();

      await act(async () => resolve([value]));
      await waitFor(() => {
        expect(result.current.customFieldValues.isLoading).toBe(false);
        expect(result.current.filterTasks([task])).toHaveLength(
          negated ? 0 : 1,
        );
      });
    },
  );

  it("reports a failed initial request and reapplies saved filters after retry", async () => {
    saveFilter();
    const { wrapper } = setup();
    vi.mocked(getCustomFieldValuesByProject).mockRejectedValueOnce(
      new Error("offline"),
    );
    const { result } = renderHook(
      () => useTaskFiltersWithLabelsSupport(null, "project-1"),
      { wrapper },
    );
    await waitFor(() =>
      expect(result.current.customFieldValues.isError).toBe(true),
    );
    expect(result.current.filterTasks([task])).toEqual([task]);
    expect(result.current.filters.customFields).toEqual({ size: ["L"] });

    vi.mocked(getCustomFieldValuesByProject).mockResolvedValue([]);
    await act(async () => {
      await result.current.customFieldValues.retry();
    });
    await waitFor(() => {
      expect(result.current.customFieldValues.isError).toBe(false);
      expect(result.current.filterTasks([task])).toEqual([]);
    });
  });

  it("keeps cached matches on a failed refresh", async () => {
    saveFilter();
    const { client, wrapper } = setup();
    client.setQueryData(["custom-field-values", "project-1"], [value]);
    vi.mocked(getCustomFieldValuesByProject).mockRejectedValue(
      new Error("offline"),
    );
    const { result } = renderHook(
      () => useTaskFiltersWithLabelsSupport(null, "project-1"),
      { wrapper },
    );
    await act(async () => {
      await result.current.customFieldValues.retry();
    });
    await waitFor(() =>
      expect(result.current.customFieldValues.isError).toBe(true),
    );
    expect(result.current.customFieldValues.hasData).toBe(true);
    expect(result.current.filterTasks([task])).toEqual([task]);
  });

  it("sends rapid edits to the same task in input order", async () => {
    const { wrapper } = setup();
    const first = {
      id: value.id,
      taskId: task.id,
      fieldId: "size",
      value: "S",
    };
    const second = { ...first, value: "M" };
    let finish!: () => void;
    const save = vi
      .mocked(setCustomFieldValue)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = () => resolve(first);
        }),
      )
      .mockResolvedValueOnce(second);
    const { result } = renderHook(
      () => useSetCustomFieldValue(task.id, task.projectId),
      { wrapper },
    );
    await act(async () => {
      const one = result.current.mutateAsync({ fieldId: "size", value: "S" });
      const two = result.current.mutateAsync({ fieldId: "size", value: "M" });
      await waitFor(() => expect(save).toHaveBeenCalled());
      const beforeFirstFinished = save.mock.calls.length;
      finish();
      await Promise.all([one, two]);
      expect(beforeFirstFinished).toBe(1);
    });
    expect(save.mock.calls.map(([args]) => args.value)).toEqual(["S", "M"]);
  });

  it("refetches the shared project values after a value mutation and updates matches", async () => {
    saveFilter();
    const { client, wrapper } = setup();
    client.setQueryData(["custom-field-values", "project-1"], [value]);
    vi.mocked(getCustomFieldValuesByProject).mockResolvedValue([
      { ...value, value: "S" },
    ]);
    vi.mocked(setCustomFieldValue).mockResolvedValue({
      id: value.id,
      taskId: task.id,
      fieldId: "size",
      value: "S",
    });
    const { result } = renderHook(
      () => ({
        filters: useTaskFiltersWithLabelsSupport(null, "project-1"),
        mutation: useSetCustomFieldValue(task.id, task.projectId),
      }),
      { wrapper },
    );
    expect(result.current.filters.filterTasks([task])).toEqual([task]);

    await act(async () => {
      await result.current.mutation.mutateAsync({
        fieldId: "size",
        value: "S",
      });
    });
    await waitFor(() =>
      expect(result.current.filters.filterTasks([task])).toEqual([]),
    );
    expect(getCustomFieldValuesByProject).toHaveBeenCalledTimes(1);
  });
});

it("filters by individual dropdown choices from both filter menus", () => {
  const { client, wrapper } = setup();
  const projectId = task.projectId;
  const workspaceId = "workspace";
  const second = { ...task, id: "second", status: "planned" };
  const third = { ...task, id: "third", status: "archived" };
  const project: ProjectWithTasks = {
    id: projectId,
    workspaceId,
    name: "Test",
    slug: "TEST",
    description: null,
    icon: null,
    isPublic: false,
    columns: [
      {
        id: "to-do",
        slug: "to-do",
        name: "To Do",
        icon: null,
        isFinal: false,
        tasks: [task],
      },
    ],
    plannedTasks: [second],
    archivedTasks: [third],
  };
  client.setQueryData(["labels", workspaceId], []);
  client.setQueryData(["active-workspace-users", workspaceId], {
    members: [],
  });
  client.setQueryData(
    ["custom-fields", projectId],
    [
      {
        id: "size",
        name: "Size",
        type: "multiselect",
        options: ["A", "B", "C", "Unused"],
      },
    ],
  );
  const values = ['["A","B"]', '["B","C"]', '["C"]'];
  client.setQueryData(
    ["custom-field-filter-values", projectId],
    [{ fieldId: "size", values }],
  );
  client.setQueryData(
    ["custom-field-values", projectId],
    [task, second, third].map((item, index) => ({
      ...value,
      taskId: item.id,
      fieldType: "multiselect",
      value: values[index],
    })),
  );
  const { result } = renderHook(
    () =>
      useProjectTaskView({ project, projectId, workspaceId, scope: "board" }),
    { wrapper },
  );
  const subject = () =>
    result.current.subjects.find((item) => item.id === "customField:size")!;
  const matches = () => result.current.filters.filteredProject!;
  const entries = () => subjectFilterEntries(subject(), "", String)[0].items;
  expect(entries().map((entry) => entry.label)).toEqual([
    "A",
    "B",
    "C",
    "Unused",
  ]);
  const search = rootFilterEntries([subject()], "B", "Custom fields");
  act(() => search[0].items[0].toggle?.());
  expect(entries()[1].checked).toBe(true);
  expect(matches().columns[0].tasks).toEqual([task]);
  expect(matches().plannedTasks).toEqual([second]);
  expect(matches().archivedTasks).toEqual([]);
  act(() => entries()[2].toggle?.());
  expect(subject().selected).toEqual(["B", "C"]);
  expect(matches().archivedTasks).toEqual([third]);
  act(() => entries()[1].toggle?.());
  act(() => subject().onNegate(true));
  expect(matches().columns[0].tasks).toEqual([task]);
  expect(matches().plannedTasks).toEqual([]);
  expect(matches().archivedTasks).toEqual([]);
  act(() => subject().onClear());
  expect(matches().plannedTasks).toEqual([second]);
});

it("restores old combination filters as individual choices without parsing literal options or other fields", () => {
  const { client, wrapper } = setup();
  const projectId = task.projectId;
  const workspaceId = "workspace";
  const storageKey = `kaneo:board-filters:${projectId}`;
  window.localStorage.setItem(
    storageKey,
    JSON.stringify({
      customFields: {
        size: ['["A","B"]', '["B","C"]', JSON.stringify(['["literal"]'])],
        note: ['["A","B"]'],
        empty: ["[]"],
      },
      status: ["review"],
      negated: ["customField:size", "customField:empty"],
    }),
  );
  client.setQueryData(["labels", workspaceId], []);
  client.setQueryData(["active-workspace-users", workspaceId], { members: [] });
  client.setQueryData(["custom-field-filter-values", projectId], []);
  client.setQueryData(["custom-field-values", projectId], []);
  client.setQueryData(
    ["custom-fields", projectId],
    [
      {
        id: "size",
        name: "Size",
        type: "multiselect",
        options: ["A", "B", "C", '["literal"]'],
      },
      { id: "note", name: "Note", type: "text" },
      { id: "empty", name: "Empty", type: "multiselect", options: ["A", "B"] },
    ],
  );
  const { result } = renderHook(
    () =>
      useProjectTaskView({
        project: null,
        projectId,
        workspaceId,
        scope: "backlog",
      }),
    { wrapper },
  );
  const subject = result.current.subjects.find(
    (item) => item.id === "customField:size",
  )!;
  expect(subject.selected).toEqual(["A", "B", "C", '["literal"]']);
  expect(subject.negated).toBe(true);
  act(() => subject.onToggle("B"));
  const saved = JSON.parse(window.localStorage.getItem(storageKey)!);
  expect(saved.negated).toEqual(["customField:size"]);
  expect(saved.status).toEqual(["review"]);
  expect(saved.customFields).toEqual({
    size: ["A", "C", '["literal"]'],
    note: ['["A","B"]'],
  });
});

it("waits for the last filter values in a burst before migrating a saved literal", async () => {
  const { client, wrapper } = setup();
  const projectId = task.projectId;
  const workspaceId = "workspace";
  const storageKey = `kaneo:board-filters:${projectId}`;
  const literal = '["A"]';
  window.localStorage.setItem(
    storageKey,
    JSON.stringify({ customFields: { size: [literal] } }),
  );
  const key = ["custom-field-filter-values", projectId];
  const field = {
    fieldId: "size",
    fieldName: "Size",
    fieldType: "multiselect",
  };
  client.setQueryData(["labels", workspaceId], []);
  client.setQueryData(["active-workspace-users", workspaceId], { members: [] });
  client.setQueryData(["custom-field-values", projectId], []);
  client.setQueryData(
    ["custom-fields", projectId],
    [
      {
        id: "size",
        name: "Size",
        type: "multiselect",
        options: ["A", literal],
      },
    ],
  );
  client.setQueryData(key, [{ ...field, values: [literal] }]);
  await client.invalidateQueries({ queryKey: key });
  vi.mocked(getCustomFieldFilterValues)
    .mockReturnValueOnce(new Promise(() => {}))
    .mockReturnValueOnce(new Promise(() => {}))
    .mockResolvedValue([{ ...field, values: [JSON.stringify([literal])] }]);
  const { result } = renderHook(
    () =>
      useProjectTaskView({
        project: null,
        projectId,
        workspaceId,
        scope: "board",
      }),
    { wrapper },
  );
  const reads = createProjectReads(client, projectId);
  act(() => {
    reads.fields();
    reads.fields();
  });
  await waitFor(() =>
    expect(result.current.filters.filters.multiselectVersion).toBe(2),
  );
  expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toMatchObject({
    customFields: { size: [literal] },
  });
});

it.each([
  { literal: "[]", otherOptions: ["B"] },
  { literal: '["A"]', otherOptions: ["A"], retry: true },
])(
  "keeps a converted dropdown filter $literal when only the literal matches and other options are $otherOptions (retry=$retry)",
  async ({ literal, otherOptions, retry }) => {
    const { client, wrapper } = setup();
    const projectId = task.projectId;
    const workspaceId = "workspace";
    const storageKey = `kaneo:board-filters:${projectId}`;
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ customFields: { size: [literal] } }),
    );
    client.setQueryData(["labels", workspaceId], []);
    client.setQueryData(["active-workspace-users", workspaceId], {
      members: [],
    });
    const options = [literal, ...otherOptions];
    client.setQueryData(
      ["custom-fields", projectId],
      [{ id: "size", name: "Size", type: "multiselect", options }],
    );
    const converted = JSON.stringify([literal]);
    if (retry) {
      vi.mocked(getCustomFieldFilterValues).mockRejectedValueOnce(
        new Error("temporary lookup failure"),
      );
    }
    vi.mocked(getCustomFieldFilterValues).mockResolvedValue([
      {
        fieldId: "size",
        fieldName: "Size",
        fieldType: "multiselect",
        values: [converted],
      },
    ]);
    client.setQueryData(
      ["custom-field-values", projectId],
      [{ ...value, fieldType: "multiselect", value: converted }],
    );
    const { result } = renderHook(
      () =>
        useProjectTaskView({
          project: null,
          projectId,
          workspaceId,
          scope: "board",
        }),
      { wrapper },
    );
    if (retry) {
      const queryKey = ["custom-field-filter-values", projectId];
      await waitFor(() =>
        expect(client.getQueryState(queryKey)?.status).toBe("error"),
      );
      const saved = JSON.parse(window.localStorage.getItem(storageKey)!);
      expect(saved.multiselectVersion).toBeUndefined();
      expect(saved.customFields.size).toEqual([literal]);
      await act(() => client.refetchQueries({ queryKey }));
    }
    await waitFor(() =>
      expect(result.current.filters.filters.multiselectVersion).toBe(2),
    );
    expect(result.current.filters.filterTasks([task])).toEqual([task]);
    expect(JSON.parse(window.localStorage.getItem(storageKey)!)).toMatchObject({
      multiselectVersion: 2,
      customFields: { size: [literal] },
    });
  },
);

it.each([
  { legacy: '  ["A","B"]  ', used: [] },
  { legacy: '["A","B"]', used: ['["A","B"]', JSON.stringify(['["A","B"]'])] },
])(
  "distinguishes an old $legacy combination from a new literal selection across reloads with $used in use",
  ({ legacy, used }) => {
    const { client, wrapper } = setup();
    const projectId = task.projectId;
    const workspaceId = "workspace";
    const storageKey = `kaneo:board-filters:${projectId}`;
    const literal = '["A","B"]';
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ customFields: { size: [legacy] } }),
    );
    client.setQueryData(["labels", workspaceId], []);
    client.setQueryData(["active-workspace-users", workspaceId], {
      members: [],
    });
    client.setQueryData(
      ["custom-field-filter-values", projectId],
      [{ fieldId: "size", values: used }],
    );
    client.setQueryData(
      ["custom-fields", projectId],
      [
        {
          id: "size",
          name: "Size",
          type: "multiselect",
          options: ["A", "B", literal],
        },
      ],
    );
    const literalTask = { ...task, id: "literal" };
    client.setQueryData(
      ["custom-field-values", projectId],
      [
        { ...value, fieldType: "multiselect", value: literal },
        {
          ...value,
          fieldType: "multiselect",
          value: JSON.stringify([literal]),
          taskId: literalTask.id,
        },
      ],
    );
    const useView = () =>
      useProjectTaskView({
        project: null,
        projectId,
        workspaceId,
        scope: "board",
      });
    const initial = renderHook(useView, { wrapper });
    const subject = () =>
      initial.result.current.subjects.find((x) => x.id === "customField:size")!;
    expect(subject().selected).toEqual(["A", "B"]);
    expect(
      initial.result.current.filters.filterTasks([task, literalTask]),
    ).toEqual([task]);
    act(() => subject().onClear());
    act(() => subject().onToggle(literal));
    initial.unmount();
    const { result } = renderHook(useView, { wrapper });
    expect(result.current.filters.filterTasks([task, literalTask])).toEqual([
      literalTask,
    ]);
    expect(
      result.current.subjects.find((x) => x.id === "customField:size")
        ?.selected,
    ).toEqual([literal]);
  },
);

it("allows a deleted dropdown choice to be removed without clearing other filters", () => {
  const { client, wrapper } = setup();
  const projectId = task.projectId;
  const workspaceId = "workspace";
  window.localStorage.setItem(
    `kaneo:board-filters:${projectId}`,
    JSON.stringify({ customFields: { size: ['["A","B"]'] } }),
  );
  client.setQueryData(["labels", workspaceId], []);
  client.setQueryData(["active-workspace-users", workspaceId], { members: [] });
  client.setQueryData(["custom-field-filter-values", projectId], []);
  client.setQueryData(["custom-field-values", projectId], []);
  client.setQueryData(
    ["custom-fields", projectId],
    [{ id: "size", name: "Size", type: "multiselect", options: ["A", "C"] }],
  );
  const { result } = renderHook(
    () =>
      useProjectTaskView({
        project: null,
        projectId,
        workspaceId,
        scope: "schedule",
      }),
    { wrapper },
  );
  const subject = () =>
    result.current.subjects.find((item) => item.id === "customField:size")!;
  const entries = () => subjectFilterEntries(subject(), "", String)[0].items;
  const removed = entries().find((item) => item.label === "B");
  expect(removed?.checked).toBe(true);
  act(() => removed?.toggle?.());
  expect(subject().selected).toEqual(["A"]);
  expect(entries().map((item) => item.label)).toEqual(["A", "C"]);
});
