import { syncLabelToGitea } from "../plugins/gitea/utils/sync-label-to-gitea";
import { syncLabelToGitHub } from "../plugins/github/utils/sync-label-to-github";
import { syncLabelToGitlab } from "../plugins/gitlab/utils/sync-label-to-gitlab";

export function syncNewTaskLabel(
  taskId: string,
  label: { name: string; color: string },
) {
  for (const sync of [syncLabelToGitHub, syncLabelToGitea, syncLabelToGitlab])
    sync(taskId, label.name, label.color).catch(() => {
      console.error("Failed to synchronize a label with an external provider");
    });
}
