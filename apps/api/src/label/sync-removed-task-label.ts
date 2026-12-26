import { removeLabelFromGitea } from "../plugins/gitea/utils/sync-label-to-gitea";
import { removeLabelFromGitHub } from "../plugins/github/utils/sync-label-to-github";
import { removeLabelFromGitlab } from "../plugins/gitlab/utils/sync-label-to-gitlab";

export function syncRemovedTaskLabel(taskId: string, name: string) {
  for (const remove of [
    removeLabelFromGitHub,
    removeLabelFromGitea,
    removeLabelFromGitlab,
  ]) {
    remove(taskId, name).catch(() => {
      console.error(
        "Failed to synchronize a label removal with an external provider",
      );
    });
  }
}
