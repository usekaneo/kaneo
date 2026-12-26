import { describe, expect, it } from "vite-plus/test";
import type { JiraIssue } from "./api-types.js";
import { issueLabels, labelColor, mapLabels } from "./labels.js";

function issue(id: string, labels: string[] | null): JiraIssue {
  return { id, key: `ABC-${id}`, fields: { labels } };
}

describe("issueLabels", () => {
  it("trims, drops blanks and dedupes", () => {
    expect(issueLabels(issue("1", [" ui ", "ui", "", "api"]))).toEqual([
      "ui",
      "api",
    ]);
    expect(issueLabels(issue("2", null))).toEqual([]);
  });
});

describe("mapLabels", () => {
  it("lists every label used in the project once, sorted by name", () => {
    expect(
      mapLabels([issue("1", ["ux", "Backend"]), issue("2", ["ux", "api"])]),
    ).toEqual([
      { key: "api", name: "api", color: labelColor("api") },
      { key: "Backend", name: "Backend", color: labelColor("Backend") },
      { key: "ux", name: "ux", color: labelColor("ux") },
    ]);
  });
});
