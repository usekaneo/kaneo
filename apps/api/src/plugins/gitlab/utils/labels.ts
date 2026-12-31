import type { IssueWrite } from "../../sync/issue-write";
import { getLabelColor } from "../../sync/label-colors";
import type { GitlabConfig } from "../config";
import { createGitlabClient } from "./gitlab-api";

/** Adds and removes labels in one request, so two status labels never coexist. */
export async function updateIssueLabelsGitlab(
  config: GitlabConfig,
  issueIid: number,
  changes: { add?: string[]; remove?: string[] },
  write: IssueWrite,
) {
  const add = changes.add ?? [];
  // GitLab removes a label when it appears in both lists.
  const remove = (changes.remove ?? []).filter((label) => !add.includes(label));
  if (!add.length && !remove.length) return;

  const client = createGitlabClient(config);
  const { projectPath } = config;
  const body: Record<string, string> = {};
  if (add.length) {
    // Create missing labels up front so GitLab does not pick its own colors.
    const labels = await client.listLabels(projectPath);
    const existing = new Set(labels.map(({ name }) => name));
    for (const name of add) {
      if (existing.has(name)) continue;
      await write(() =>
        client.createLabel(projectPath, name, getLabelColor(name)),
      );
      existing.add(name);
    }
    body.add_labels = add.join(",");
  }
  if (remove.length) body.remove_labels = remove.join(",");

  await write(() => client.updateIssue(projectPath, issueIid, body));
}
