import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { pickLabels } from "./pick-labels.js";
import { taskLabel, workspaceLabel } from "./test-labels.js";

const bug = workspaceLabel("l_bug", "Bug");
const docs = workspaceLabel("l_docs", "Docs");
const labels = [docs, bug, taskLabel("c1", "Bug", "t1")];

describe("pickLabels", () => {
  it("returns workspace labels in the order asked, without duplicates", () => {
    expect(pickLabels(labels, [" BUG ", "l_docs", "Bug"])).toEqual(
      Result.succeed([bug, docs]),
    );
  });

  it("lists unknown names including task copies and quotes the creation hint", () => {
    const result = pickLabels(labels, ["Bug", "Needs review", "c1"]);
    expect(Result.isFailure(result) && result.failure).toMatchObject({
      message: 'No labels named "Needs review", "c1" in this workspace.',
      hint: expect.stringContaining('kaneo label create "Needs review"'),
    });
  });

  it("refuses labels that are being deleted", () => {
    const deleting = workspaceLabel("l_old", "Old", {
      deletionStartedAt: "2026-10-01T00:00:00.000Z",
    });
    expect(Result.isFailure(pickLabels([deleting], ["old"]))).toBe(true);
  });

  it("requires an id unless the spelling matches exactly", () => {
    const lower = workspaceLabel("l_bug2", "bug");
    expect(pickLabels([bug, lower], ["bug"])).toEqual(Result.succeed([lower]));
    const result = pickLabels([bug, lower], ["BUG"]);
    expect(Result.isFailure(result) && result.failure.hint).toBe(
      "Pass the label id instead: Bug (l_bug), bug (l_bug2).",
    );
  });
});
