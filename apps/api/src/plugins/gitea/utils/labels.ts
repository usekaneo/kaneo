import type { IssueWrite } from "../../sync/issue-write";
import { getLabelColor } from "../../sync/label-colors";
import type { GiteaConfig } from "../config";
import { createGiteaClient } from "./gitea-api";

export async function addLabelsToIssueGitea(
  config: GiteaConfig,
  issueIndex: number,
  names: string[],
  write: IssueWrite,
) {
  if (!names.length) return;

  const client = createGiteaClient(config);
  const { repositoryOwner: owner, repositoryName: repo } = config;
  const labels = await client.listLabels(owner, repo);
  const byName = new Map(labels.map((label) => [label.name, label.id]));
  const ids: number[] = [];
  for (const name of names) {
    let id = byName.get(name);
    if (id === undefined) {
      const created = await write(() =>
        client.createLabel(owner, repo, name, getLabelColor(name)),
      );
      id = created.id;
      byName.set(name, id);
    }
    ids.push(id);
  }

  await write(() => client.addLabelsToIssue(owner, repo, issueIndex, ids));
}

export async function removeLabelGitea(
  config: GiteaConfig,
  issueIndex: number,
  labelName: string,
  write: IssueWrite,
) {
  const client = createGiteaClient(config);
  const { repositoryOwner: owner, repositoryName: repo } = config;
  const labels = await client.listLabels(owner, repo);
  const label = labels.find(({ name }) => name === labelName);
  if (!label) return;
  await write(() =>
    client.removeLabelFromIssue(owner, repo, issueIndex, label.id),
  );
}
