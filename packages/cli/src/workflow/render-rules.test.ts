import { expect, it } from "vite-plus/test";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { renderRuleList } from "./render-rules.js";
import { toRuleJson } from "./rule-json.js";

it("keeps rule keys visible for unknown events and deleted columns", () => {
  const merged = {
    id: "r1",
    integrationType: "github",
    eventType: "pr_merged",
    columnId: "col_done",
    columnName: "Done",
    columnSlug: "done",
  };
  const lines = renderRuleList(makeUi(plainCapabilities), {
    projectName: "Kaneo Web",
    rules: [
      toRuleJson(merged),
      toRuleJson({
        ...merged,
        id: "r2",
        integrationType: "gitlab",
        eventType: "custom_event",
        columnId: "old",
        columnName: null,
        columnSlug: null,
      }),
    ],
  });
  expect(lines[1]).toMatch(
    /GitHub .*Pull request merged .*Done .*github pr_merged/u,
  );
  expect(lines[2]).toMatch(
    /GitLab .*custom_event .*missing column .*gitlab custom_event/u,
  );
});
