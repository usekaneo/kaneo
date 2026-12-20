import { sameConfig } from "../../sync/same-config";
import type { PluginContext } from "../../types";
import {
  issueEditScope,
  parseDeferredIssueEdit,
} from "../utils/deferred-issue-edit";
import { parseLinkMetadata } from "../utils/parse-link-metadata";
import { isRestoreRetry } from "../utils/restore-retry";
import { linkedTaskScope } from "./integration-task-scope";
import { updateExternalLink } from "./link-manager";
import { withIntegrationLink } from "./with-integration-link";

// The restore owns state only. Record which text fields changed after the
// return, never a snapshot that could overwrite edits made while away.
export function deferRestoredTaskText(
  link: { id: string; taskId: string; externalId: string },
  context: PluginContext,
  field: "title" | "description",
  value: string,
) {
  const binding = {
    id: context.integrationId,
    projectId: context.projectId,
    type: "github",
    config: JSON.stringify(context.config),
  };
  return withIntegrationLink(
    link,
    binding,
    async (tx, _afterCommit, locked) => {
      if (
        locked.resourceType !== "issue" ||
        locked.externalId !== link.externalId
      )
        return;
      const metadata = parseLinkMetadata(locked.metadata, {
        externalLinkId: link.id,
        source: "restore_text",
      });
      if (
        metadata.syncRestored !== true ||
        metadata.syncRestoreRepositoryId !== String(context.config.repositoryId)
      )
        return;
      const task = await tx.query.taskTable.findFirst({
        where: linkedTaskScope(link.taskId, context.projectId),
        columns: { title: true, description: true },
      });
      if (!task || (task[field] ?? "") !== value) return;
      // Verification can finish between the handler's read and this lock.
      if (metadata.syncInitializationPending !== true) return "ready" as const;
      const job = parseDeferredIssueEdit(metadata.deferredIssueEdit);
      const scope = issueEditScope(binding);
      if (!job || !isRestoreRetry(job) || job.scope !== scope) return;
      await updateExternalLink(
        link.id,
        { deferredEdit: { fields: [], repairFields: [field], scope } },
        tx,
      );
    },
    {
      type: "github",
      validate: (current) => sameConfig(binding.config, current.config),
    },
    "restore-reservation",
  );
}
