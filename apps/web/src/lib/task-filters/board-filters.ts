export type BoardFilters = {
  multiselectVersion?: 2;
  status: string[] | null;
  priority: string[] | null;
  assignee: string[] | null;
  dueDate: string[] | null;
  startDate?: string[] | null;
  labels: string[] | null;
  customFields: Record<string, string[]> | null;
  project: string[] | null;
  negated?: string[] | null;
};
