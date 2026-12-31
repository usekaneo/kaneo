import { getTableColumns } from "drizzle-orm";
import db from "../../database";
import { labelTable } from "../../database/schema";
import { visibleWorkspaceLabel } from "../visible-workspace-label";

const { workspaceLabelId: _link, ...columns } = getTableColumns(labelTable);

function getLabelsByWorkspaceId(
  workspaceId: string,
  userId: string,
  definitionsOnly = false,
) {
  return db
    .select(columns)
    .from(labelTable)
    .where(visibleWorkspaceLabel(workspaceId, userId, definitionsOnly));
}

export default getLabelsByWorkspaceId;
