import { asc, eq } from "drizzle-orm";
import db from "../../database";
import { customFieldDefinitionTable } from "../../database/schema";
import { readOptions } from "../choice-options";

async function getCustomFieldsByProject(projectId: string) {
  const fields = await db
    .select()
    .from(customFieldDefinitionTable)
    .where(eq(customFieldDefinitionTable.projectId, projectId))
    .orderBy(asc(customFieldDefinitionTable.position));
  return fields.map((field) => ({
    ...field,
    options: field.options == null ? null : readOptions(field.options),
  }));
}

export default getCustomFieldsByProject;
