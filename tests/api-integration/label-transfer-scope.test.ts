import { beforeEach, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import assignLabelToTask from "../../apps/api/src/label/controllers/assign-label-to-task";
import deleteLabel from "../../apps/api/src/label/controllers/delete-label";
import getLabel from "../../apps/api/src/label/controllers/get-label";
import unassignLabelFromTask from "../../apps/api/src/label/controllers/unassign-label-from-task";
import updateLabel from "../../apps/api/src/label/controllers/update-label";
import { resetTestDatabase } from "./helpers/database";
import {
  createWorkspaceMember,
  createProjectFixture,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

// Model the point after middleware granted access but before a controller
// runs. The label and its task now belong to the destination workspace.
it.each(["read", "edit", "assign", "detach", "delete"])(
  "rejects a stale label %s after a project transfer",
  async (operation) => {
    const { workspace: source } = await createWorkspaceMember();
    const { workspace: target, user } = await createWorkspaceMember();
    const { project } = await createProjectFixture({ workspaceId: target.id });
    const [task] = await db
      .insert(schema.taskTable)
      .values({ projectId: project.id, title: "Moved task" })
      .returning();
    const [copy] = await db
      .insert(schema.labelTable)
      .values({
        workspaceId: target.id,
        taskId: task!.id,
        name: "Original",
        color: "#123456",
      })
      .returning();
    const id = copy!.id;
    const actions: Record<string, () => Promise<unknown>> = {
      read: () => getLabel(id, source.id),
      edit: () => updateLabel(id, "Changed", "#abcdef", source.id),
      assign: () => assignLabelToTask(id, task!.id, user.id, source.id),
      detach: () => unassignLabelFromTask(id, user.id, source.id),
      delete: () => deleteLabel(id, user.id, source.id),
    };
    await expect(actions[operation]!()).rejects.toMatchObject({ status: 404 });
    expect(await db.query.labelTable.findMany()).toEqual([copy]);
  },
);
