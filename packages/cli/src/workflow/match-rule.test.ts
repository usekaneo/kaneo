import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { parseIntegration, parseWorkflowEvent } from "./events.js";
import { matchRule } from "./match-rule.js";
import type { RuleJson } from "./rule-json.js";

function rule(id: string, integration: string, event: string): RuleJson {
  return {
    id,
    integration,
    event,
    column: { id: "col_done", name: "Done", slug: "done" },
  };
}

const githubMerged = rule("r1", "github", "pr_merged");
const gitlabMerged = rule("r2", "gitlab", "pr_merged");
const githubPush = rule("r3", "github", "branch_push");
const rules = [githubMerged, gitlabMerged, githubPush];

describe("matchRule", () => {
  it("finds a rule by id", () => {
    expect(matchRule(rules, { id: "r2" })).toEqual({
      kind: "found",
      rule: gitlabMerged,
    });
    expect(matchRule(rules, { id: "nope" })).toEqual({ kind: "none" });
  });

  it("finds the only rule for an event", () => {
    const event = Result.getOrThrow(parseWorkflowEvent("push"));
    expect(matchRule(rules, { event })).toEqual({
      kind: "found",
      rule: githubPush,
    });
    expect(matchRule(rules, { event: "issue_closed" })).toEqual({
      kind: "none",
    });
  });

  it("asks for the integration when an event has several rules", () => {
    const event = Result.getOrThrow(parseWorkflowEvent("MR-merged"));
    expect(matchRule(rules, { event })).toEqual({
      kind: "ambiguous",
      rules: [githubMerged, gitlabMerged],
    });
    const integration = Result.getOrThrow(parseIntegration(" GitLab "));
    expect(matchRule(rules, { event, integration })).toEqual({
      kind: "found",
      rule: gitlabMerged,
    });
  });
});
