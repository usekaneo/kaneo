import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { parseIntegration, parseWorkflowEvent } from "./events.js";

describe("parseWorkflowEvent", () => {
  it("accepts normalized API keys and readable event labels", () => {
    expect(parseWorkflowEvent("PR-Merged")).toEqual(
      Result.succeed("pr_merged"),
    );
    expect(parseWorkflowEvent("Pull request opened")).toEqual(
      Result.succeed("pr_opened"),
    );
  });

  it("rejects inherited properties as event names", () => {
    expect(Result.isFailure(parseWorkflowEvent("constructor"))).toBe(true);
  });
});

it("rejects integrations without workflow rules", () => {
  expect(Result.isFailure(parseIntegration("slack"))).toBe(true);
});
