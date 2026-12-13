import type { ImportedLabel } from "@kaneo/importers";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { labelConflict } from "../../label/with-label-transaction";
import type db from "../../database";
import { labelTable } from "../../database/schema";
import { chunk } from "./chunk";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type TaskLabelKeys = { id: string; labelKeys: readonly string[] };

const DEFAULT_LABEL_COLOR = "gray";
const MAX_COLOR_LENGTH = 64;

function importColor(color: string | undefined) {
  const trimmed = color?.trim();
  return trimmed && trimmed.length <= MAX_COLOR_LENGTH
    ? trimmed
    : DEFAULT_LABEL_COLOR;
}

export async function writeImportLabels(
  tx: Transaction,
  workspaceId: string,
  labels: readonly ImportedLabel[],
  tasks: readonly TaskLabelKeys[],
): Promise<number> {
  const byKey = new Map(labels.map((label) => [label.key, label]));
  const colors = new Map<string, string>();
  const taskLabels: { taskId: string; name: string }[] = [];

  for (const task of tasks) {
    const names = new Set<string>();
    for (const key of task.labelKeys) {
      const label = byKey.get(key);
      const name = label?.name.trim();
      if (!label || !name) continue;
      names.add(name);
      if (!colors.has(name)) colors.set(name, importColor(label.color));
    }
    for (const name of names) taskLabels.push({ taskId: task.id, name });
  }

  const names = [...colors.keys()];
  if (names.length === 0) return 0;

  const definitionsByName = new Map<string, { id: string; color: string }>();
  for (const batch of chunk(names)) {
    const scope = and(
      eq(labelTable.workspaceId, workspaceId),
      isNull(labelTable.taskId),
      inArray(labelTable.name, batch),
    );
    // Include pending definitions in this snapshot. An INSERT racing the
    // final DELETE could otherwise wait for it and recreate the label.
    const existing = await tx
      .select({ name: labelTable.name, id: labelTable.id })
      .from(labelTable)
      .where(scope);
    const reserved = new Map(existing.map(({ name, id }) => [name, id]));
    const missing = batch.filter((name) => !reserved.has(name));
    if (missing.length) {
      await tx
        .insert(labelTable)
        .values(
          missing.map((name) => ({
            name,
            color: colors.get(name) ?? DEFAULT_LABEL_COLOR,
            workspaceId,
          })),
        )
        .onConflictDoNothing({
          target: [labelTable.workspaceId, labelTable.name],
          where: isNull(labelTable.taskId),
        });
    }

    const definitions = await tx
      .select({
        id: labelTable.id,
        name: labelTable.name,
        color: labelTable.color,
      })
      .from(labelTable)
      .where(and(scope, isNull(labelTable.deletionStartedAt)))
      .for("share");
    for (const definition of definitions) {
      const originalId = reserved.get(definition.name);
      if (originalId !== undefined && originalId !== definition.id) continue;
      definitionsByName.set(definition.name, definition);
    }
  }

  for (const batch of chunk(taskLabels)) {
    const assignments = batch.flatMap(({ taskId, name }) => {
      const definition = definitionsByName.get(name);
      if (!definition) return [];
      return [
        {
          name,
          color: definition.color,
          taskId,
          workspaceId,
          workspaceLabelId: definition.id,
        },
      ];
    });
    if (!assignments.length) continue;
    const inserted = await tx
      .insert(labelTable)
      .values(assignments)
      .onConflictDoNothing({ target: [labelTable.taskId, labelTable.name] });
    if (inserted.rowCount !== assignments.length) throw labelConflict();
  }

  return definitionsByName.size;
}
