import { expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import {
  projectSlugsFixture,
  relationsFixture,
  resolvedTask,
  webUrl,
} from "../task-view/test-task-view.js";
import { groupRelations } from "./group-relations.js";
import { renderRelationList } from "./render-relation-list.js";

it("keeps grouped relations and subtask counts readable at 50 columns", () => {
  const ui = makeUi({ ...plainCapabilities, columns: 50 });
  const lines = renderRelationList(ui, {
    label: "KAN-12",
    title: resolvedTask.task.title,
    url: resolvedTask.url,
    relations: groupRelations(relationsFixture, resolvedTask.task.id, {
      projectSlugs: projectSlugsFixture,
      workspaceId: resolvedTask.workspaceId,
      webUrl,
    }),
  });
  const text = lines.join("\n");
  expect(text).toContain("Subtasks 2 of 5 done");
  expect(text).toMatch(/KAN-17 .*…/u);
  expect(text).toMatch(/Blocked by\s+● KAN-9/u);
  expect(text).toMatch(/Related\s+● MOB-3/u);
  for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(50);
});
