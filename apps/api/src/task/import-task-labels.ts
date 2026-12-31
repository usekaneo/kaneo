import { and, eq, inArray, isNull } from "drizzle-orm";
import { labelTable } from "../database/schema";
import { ensureWorkspaceLabel } from "../label/ensure-workspace-label";
import { insertTaskLabel } from "../label/insert-task-label";
import type { LabelTransaction } from "../label/with-label-transaction";

const DEFAULT_LABEL_COLOR = "gray";

export type ImportTaskLabel = { name: string; color?: string };

export type ResolvedImportLabel =
  | {
      ok: true;
      definition: typeof labelTable.$inferSelect;
      created: boolean;
    }
  | { ok: false; warning: string };

function labelKey(name: string) {
  return name.normalize("NFKC").trim().toLowerCase();
}

// The route validates length, so a blank name here is the only thing to drop.
export function requestedImportLabels(labels: readonly ImportTaskLabel[]) {
  const seen = new Set<string>();
  const requested: ImportTaskLabel[] = [];
  for (const label of labels) {
    const name = label.name.trim();
    const key = labelKey(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    requested.push({ name, color: label.color?.trim() || undefined });
  }
  return requested;
}

async function workspaceLabelDefinitions(
  tx: LabelTransaction,
  workspaceId: string,
) {
  return tx
    .select()
    .from(labelTable)
    .where(
      and(
        eq(labelTable.workspaceId, workspaceId),
        isNull(labelTable.taskId),
        isNull(labelTable.deletionStartedAt),
      ),
    )
    .for("share");
}

function matchingDefinitions(
  definitions: readonly (typeof labelTable.$inferSelect)[],
  name: string,
) {
  const wanted = labelKey(name);
  return definitions.filter(
    (definition) => labelKey(definition.name) === wanted,
  );
}

// A name matches case-insensitively, the same way the CLI matches one. Two
// definitions that fold to the same name are ambiguous, so neither is used.
// The definitions are read once per task and reused for every label on it.
export async function resolveImportLabels(
  tx: LabelTransaction,
  workspaceId: string,
  labels: readonly ImportTaskLabel[],
  canCreateLabel: boolean,
): Promise<ResolvedImportLabel[]> {
  if (labels.length === 0) return [];
  const definitions = await workspaceLabelDefinitions(tx, workspaceId);
  const resolved: ResolvedImportLabel[] = [];
  for (const label of labels) {
    const matches = matchingDefinitions(definitions, label.name);
    const [existing] = matches;
    if (matches.length > 1 || !existing) {
      if (matches.length > 1) {
        resolved.push({
          ok: false,
          warning: `Label "${label.name}" matches more than one workspace label and was skipped.`,
        });
        continue;
      }
      if (!canCreateLabel) {
        resolved.push({
          ok: false,
          warning: `Label "${label.name}" does not exist and was skipped. Creating it needs label:create permission.`,
        });
        continue;
      }
      const { definition, created } = await ensureWorkspaceLabel(
        tx,
        label.name,
        label.color || DEFAULT_LABEL_COLOR,
        workspaceId,
      );
      definitions.push(definition);
      resolved.push({ ok: true, definition, created });
      continue;
    }
    resolved.push({ ok: true, definition: existing, created: false });
  }
  return resolved;
}

export async function attachImportLabels(
  tx: LabelTransaction,
  task: { id: string; workspaceId: string },
  definitions: readonly (typeof labelTable.$inferSelect)[],
) {
  const attached: (typeof labelTable.$inferSelect)[] = [];
  for (const definition of definitions) {
    const assignment = await insertTaskLabel(tx, task, definition, false);
    attached.push(assignment.label);
  }
  return attached;
}

export async function loadImportLabelDefinitions(
  tx: LabelTransaction,
  workspaceId: string,
  ids: readonly string[],
) {
  if (ids.length === 0) return [];
  return tx
    .select()
    .from(labelTable)
    .where(
      and(
        eq(labelTable.workspaceId, workspaceId),
        isNull(labelTable.taskId),
        inArray(labelTable.id, [...ids]),
      ),
    );
}
