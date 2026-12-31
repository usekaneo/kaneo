import db from "../../database";

function getLabelsByTaskId(taskId: string, workspaceId: string) {
  return db.query.labelTable.findMany({
    columns: { workspaceLabelId: false },
    where: (label, { and, eq }) =>
      and(eq(label.taskId, taskId), eq(label.workspaceId, workspaceId)),
  });
}

export default getLabelsByTaskId;
