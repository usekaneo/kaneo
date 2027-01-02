import { savedViewTable } from "../database/schema";

export const savedViewColumns = {
  id: savedViewTable.id,
  projectId: savedViewTable.projectId,
  name: savedViewTable.name,
  config: savedViewTable.config,
  createdAt: savedViewTable.createdAt,
  updatedAt: savedViewTable.updatedAt,
};
