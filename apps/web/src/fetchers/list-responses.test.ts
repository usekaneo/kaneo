import { afterEach, expect, it, vi } from "vite-plus/test";
import { getAdminWorkspaceRoles } from "./admin/get-admin-workspace-roles";
import getCustomFieldFilterValues from "./custom-field/get-custom-field-filter-values";
import getCustomFieldValuesByTask from "./custom-field/get-custom-field-values-by-task";
import getCustomFieldsByProject from "./custom-field/get-custom-fields-by-project";
import globalSearch from "./search/global-search";
import getAssignedTasks from "./task/get-assigned-tasks";
import getTaskRelations from "./task-relation/get-task-relations";
import getWorkspaceProjectAccess from "./workspace-user/get-workspace-project-access";

afterEach(() => {
  vi.restoreAllMocks();
});

const projectId = "project";
const workspaceId = "workspace";
const taskId = "task";

it("distinguishes empty task relations from a malformed list or row", async () => {
  const request = vi.spyOn(globalThis, "fetch");
  request.mockResolvedValueOnce(Response.json([]));
  await expect(getTaskRelations(taskId)).resolves.toEqual([]);
  for (const payload of [{}, null, [null], [{ id: 1 }]]) {
    request.mockResolvedValueOnce(Response.json(payload));
    await expect(getTaskRelations(taskId)).rejects.toThrow(
      "Invalid list response",
    );
  }
});

it("accepts string roles and rejects a broken role list", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(["member"]))
    .mockResolvedValueOnce(Response.json([null]));
  await expect(getAdminWorkspaceRoles(workspaceId)).resolves.toEqual([
    "member",
  ]);
  await expect(getAdminWorkspaceRoles(workspaceId)).rejects.toThrow();
});

it("keeps HTTP errors distinct from invalid successful responses", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({ message: "Denied" }, { status: 403 }),
  );
  await expect(getCustomFieldsByProject({ projectId })).rejects.toMatchObject({
    status: 403,
    message: "Denied",
  });
});

it.each([
  {
    name: "assigned task labels",
    load: () => getAssignedTasks(workspaceId),
    valid: {
      tasks: [{ id: taskId, labels: [{ id: "l", name: "Bug", color: "red" }] }],
      total: 1,
    },
    invalid: { tasks: [{ id: taskId, labels: [null] }], total: 1 },
  },
  {
    name: "search results",
    load: () => globalSearch({ workspaceId, q: "test" }),
    valid: { results: [{ id: taskId, title: "Test" }] },
    invalid: { results: {} },
  },
  {
    name: "filter choices",
    load: () => getCustomFieldFilterValues({ projectId }),
    valid: [{ fieldId: "size", values: ["small"] }],
    invalid: [{ fieldId: "size", values: [42] }],
  },
  {
    name: "task values",
    load: () => getCustomFieldValuesByTask({ taskId }),
    valid: [
      {
        taskId,
        fieldId: "size",
        fieldType: "dropdown",
        fieldName: "Size",
        value: null,
      },
    ],
    invalid: [
      {
        taskId,
        fieldId: "size",
        fieldType: "dropdown",
        fieldName: "Size",
        value: {},
      },
    ],
  },
  {
    name: "user project access",
    load: () => getWorkspaceProjectAccess(workspaceId),
    valid: [{ userId: "user", projectIds: [projectId] }],
    invalid: [{ userId: "user", projectIds: {} }],
  },
])(
  "checks nested $name without dropping valid rows",
  async ({ load, valid, invalid }) => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json(valid))
      .mockResolvedValueOnce(Response.json(invalid));
    await expect(load()).resolves.toEqual(valid);
    await expect(load()).rejects.toThrow("Invalid list response");
  },
);

it("rejects malformed entries before a picker tries to search their labels", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json([
      { id: "size", name: "Size", type: "dropdown", options: ["S", null] },
    ]),
  );
  await expect(getCustomFieldsByProject({ projectId })).rejects.toThrow();
});
