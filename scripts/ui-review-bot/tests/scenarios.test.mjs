import assert from "node:assert/strict";
import test from "node:test";
import { createFixtureSession } from "../fixtures.mjs";
import { checkSupportedSurface, customFieldPlan } from "../scenarios.mjs";

test("site changes cannot generate unrelated task screenshots", () => {
  assert.throws(
    () =>
      checkSupportedSurface([
        { path: "apps/site/components/landing/hero.tsx" },
        { path: "apps/web/src/main.tsx" },
        { path: "apps/web/index.html" },
      ]),
    /previews apps\/web only/,
  );
  assert.doesNotThrow(() =>
    checkSupportedSurface([
      { path: "apps/docs/openapi.json" },
      { path: "apps/web/src/components/task/task-details-content.tsx" },
    ]),
  );
});

test("multiselect previews choose an unselected fixture option with the section open or collapsed", () => {
  const session = createFixtureSession({
    customFields: true,
    multiselect: true,
  });
  const api = (path) => session(`http://app/api/custom-field/${path}`, "GET");
  const [field] = api("project/ui-review-project");
  const selected = JSON.parse(api("task/ui-review-task")[0].value);
  const preview = customFieldPlan(false).scenarios[2];
  const expanded = preview.actions;
  const collapsed = customFieldPlan(true).scenarios[2].actions;
  assert.equal(collapsed[0].name, preview.focus.name);
  assert.deepEqual(collapsed.slice(1), expanded);
  assert.equal(expanded[0].name, selected[0]);
  const option = expanded.find(
    (action) => action.type === "click" && action.role === "option",
  );
  assert.ok(preview.visible.some((target) => target.name === option.name));
  assert.ok(field.options.includes(option.name));
  assert.ok(!selected.includes(option.name));
});
