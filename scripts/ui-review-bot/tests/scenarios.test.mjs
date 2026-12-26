import assert from "node:assert/strict";
import test from "node:test";
import { createFixtureSession } from "../fixtures.mjs";
import {
  checkSupportedSurface,
  customFieldPlan,
  timeTrackingPlan,
} from "../scenarios.mjs";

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
  const expanded = customFieldPlan(false).scenarios[2].actions;
  const collapsed = customFieldPlan(true).scenarios[2].actions;
  assert.equal(collapsed[0].name, "Custom Fields");
  assert.deepEqual(collapsed.slice(1), expanded);
  assert.equal(expanded[0].name, selected[0]);
  const option = expanded.find(
    (action) => action.type === "click" && action.role === "option",
  );
  assert.ok(field.options.includes(option.name));
  assert.ok(!selected.includes(option.name));
});

test("new time controls are never required on the base revision", () => {
  const plan = timeTrackingPlan();
  assert.equal(plan.scenarios.length, 3);
  for (const scenario of plan.scenarios) {
    assert.ok(scenario.focus);
    assert.ok(scenario.actions.every((action) => action.only === "after"));
    assert.ok(
      scenario.visible.every(
        (target) => !["Running", "0m"].includes(target.name),
      ),
    );
  }
});
