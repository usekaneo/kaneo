import { and, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../../database";
import {
  columnTable,
  customFieldDefinitionTable,
  projectTable,
} from "../../database/schema";
import { insertProject } from "./insert-project";
import { lockProjectOrdering } from "./project-placement";

export default async function duplicateProject(
  projectId: string,
  workspaceId: string,
  { name, slug, icon }: { name: string; slug: string; icon: string },
  userId: string,
) {
  return db.transaction(async (tx) => {
    // Reorders lock the workspace before project rows, so acquire it before FOR SHARE.
    await lockProjectOrdering(tx, workspaceId);
    const [source] = await tx
      .select()
      .from(projectTable)
      .where(
        and(
          eq(projectTable.id, projectId),
          eq(projectTable.workspaceId, workspaceId),
        ),
      )
      .for("share");
    if (!source) throw new HTTPException(404, { message: "Project not found" });
    if (source.name.trim().toLowerCase() === name.trim().toLowerCase()) {
      throw new HTTPException(400, { message: "Choose a new project name" });
    }

    const created = await insertProject(tx, {
      workspaceId,
      name,
      slug,
      icon,
      userId,
      seedDefaultColumns: false,
      projectOrderingLocked: true,
    });
    if (!created) {
      throw new HTTPException(500, { message: "Project creation failed" });
    }

    // Both collections must come from the same statement snapshot.
    const { rows } = await tx.execute<{
      columns: Pick<
        typeof columnTable.$inferSelect,
        "name" | "slug" | "position" | "icon" | "color" | "isFinal"
      >[];
      fields: Pick<
        typeof customFieldDefinitionTable.$inferSelect,
        | "name"
        | "type"
        | "required"
        | "defaultValue"
        | "options"
        | "hiddenOptions"
        | "position"
      >[];
    }>(sql`
        SELECT
          COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'name', ${columnTable.name},
              'slug', ${columnTable.slug},
              'position', ${columnTable.position},
              'icon', ${columnTable.icon},
              'color', ${columnTable.color},
              'isFinal', ${columnTable.isFinal}
            ))
            FROM ${columnTable}
            WHERE ${columnTable.projectId} = ${projectId}
          ), '[]'::jsonb) AS columns,
          COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'name', ${customFieldDefinitionTable.name},
              'type', ${customFieldDefinitionTable.type},
              'required', ${customFieldDefinitionTable.required},
              'defaultValue', ${customFieldDefinitionTable.defaultValue},
              'options', ${customFieldDefinitionTable.options},
              'hiddenOptions', ${customFieldDefinitionTable.hiddenOptions},
              'position', ${customFieldDefinitionTable.position}
            ))
            FROM ${customFieldDefinitionTable}
            WHERE ${customFieldDefinitionTable.projectId} = ${projectId}
          ), '[]'::jsonb) AS fields
      `);
    const configuration = rows[0];
    if (!configuration) {
      throw new HTTPException(500, {
        message: "Project configuration read failed",
      });
    }
    const { columns, fields } = configuration;
    if (columns.length) {
      await tx.insert(columnTable).values(
        columns.map(({ name, slug, position, icon, color, isFinal }) => ({
          projectId: created.id,
          name,
          slug,
          position,
          icon,
          color,
          isFinal,
        })),
      );
    }
    if (fields.length) {
      await tx.insert(customFieldDefinitionTable).values(
        fields.map(
          ({
            name,
            type,
            required,
            defaultValue,
            options,
            hiddenOptions,
            position,
          }) => ({
            projectId: created.id,
            name,
            type,
            required,
            defaultValue,
            options,
            hiddenOptions,
            position,
          }),
        ),
      );
    }
    const [result] = await tx
      .update(projectTable)
      .set({ includeSubtasks: source.includeSubtasks })
      .where(eq(projectTable.id, created.id))
      .returning();
    return result;
  });
}
