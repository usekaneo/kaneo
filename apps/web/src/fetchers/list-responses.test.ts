import { afterEach, expect, it, vi } from "vite-plus/test";
import getTaskActivity from "./activity/get-activites-by-task-id";
import getWorkspaceActivities from "./activity/get-workspace-activities";
import { getAdminWebhookDeliveries } from "./admin/get-admin-webhook-deliveries";
import { getAdminWorkspaceMembers } from "./admin/get-admin-workspace-members";
import { getAdminWorkspaceRoles } from "./admin/get-admin-workspace-roles";
import { getCalendarFeeds, getCalendarLabels } from "./calendar-feed";
import getColumns from "./column/get-columns";
import getCustomFieldFilterValues from "./custom-field/get-custom-field-filter-values";
import getCustomFieldValuesByProject from "./custom-field/get-custom-field-values-by-project";
import getCustomFieldValuesByTask from "./custom-field/get-custom-field-values-by-task";
import getCustomFieldsByProject from "./custom-field/get-custom-fields-by-project";
import getExternalLinks from "./external-link/get-external-links";
import { getPendingInvitations } from "./invitation/get-pending-invitations";
import getWorkspaceLabels from "./label/get-label-by-workspace";
import getTaskLabels from "./label/get-labels-by-task";
import getNotifications from "./notification/get-notifications";
import getProjects from "./project/get-projects";
import globalSearch from "./search/global-search";
import getAssignedTasks from "./task/get-assigned-tasks";
import getProjectTaskRelations from "./task-relation/get-project-task-relations";
import getTaskRelations from "./task-relation/get-task-relations";
import getTimeEntries from "./time-entry/get-time-entries";
import getWorkflowRules from "./workflow-rule/get-workflow-rules";
import getProjectMembers from "./workspace-user/get-project-members";
import getWorkspaceProjectAccess from "./workspace-user/get-workspace-project-access";

afterEach(() => {
  vi.restoreAllMocks();
});

const projectId = "project";
const workspaceId = "workspace";
const taskId = "task";

it.each([
  ["custom fields", () => getCustomFieldsByProject({ projectId })],
  ["filter values", () => getCustomFieldFilterValues({ projectId })],
  ["task values", () => getCustomFieldValuesByTask({ taskId })],
  ["project values", () => getCustomFieldValuesByProject({ projectId })],
  ["workspace labels", () => getWorkspaceLabels({ workspaceId })],
  ["task labels", () => getTaskLabels({ taskId })],
  ["columns", () => getColumns(projectId)],
  ["projects", () => getProjects({ workspaceId })],
  ["project members", () => getProjectMembers({ workspaceId, projectId })],
  ["project access", () => getWorkspaceProjectAccess(workspaceId)],
  ["project relations", () => getProjectTaskRelations(projectId)],
  ["task relations", () => getTaskRelations(taskId)],
  ["links", () => getExternalLinks(taskId)],
  ["time entries", () => getTimeEntries(taskId)],
  ["task activity", () => getTaskActivity({ taskId })],
  ["workspace activity", () => getWorkspaceActivities(workspaceId)],
  ["notifications", () => getNotifications(workspaceId)],
  ["invitations", () => getPendingInvitations()],
  ["workflow rules", () => getWorkflowRules(projectId)],
  ["calendar feeds", () => getCalendarFeeds(projectId)],
  ["calendar labels", () => getCalendarLabels(projectId)],
  ["admin members", () => getAdminWorkspaceMembers(workspaceId)],
  ["admin roles", () => getAdminWorkspaceRoles(workspaceId)],
  ["webhook deliveries", () => getAdminWebhookDeliveries("webhook")],
] as const)(
  "distinguishes an empty list of %s from a broken response",
  async (_, load) => {
    const request = vi.spyOn(globalThis, "fetch");
    request.mockResolvedValueOnce(Response.json([]));
    await expect(load()).resolves.toEqual([]);
    for (const payload of [{}, null, [null]]) {
      request.mockResolvedValueOnce(Response.json(payload));
      await expect(load()).rejects.toThrow();
    }
  },
);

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
