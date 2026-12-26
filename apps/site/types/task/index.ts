type Task = {
  id: string;
  number: number;
  title: string;
  labels: Array<{ id: string; name: string; color: string }>;
  status: string;
  priority: string | null;
  startDate: string | null;
  dueDate: string | null;
  assigneeName?: string | null;
  assigneeImage?: string | null;
  description: string | null;
  projectId: string;
  userId: string | null;
};

export default Task;
