import { api } from "./endpoints";

export async function loadWorkspaceLabels(workspaceId: string) {
  const list = await api.workspaceLabels(workspaceId, {
    definitionsOnly: "true",
  });
  const seen = new Set<string>();
  return list
    .filter((label) => {
      // Older servers still return task assignments.
      if (label.taskId || label.deletionStartedAt || seen.has(label.name))
        return false;
      seen.add(label.name);
      return true;
    })
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}
