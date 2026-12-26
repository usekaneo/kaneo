import createProject from "@/fetchers/project/create-project";
import importTasks, { type TaskToImport } from "@/fetchers/task/import-tasks";

export async function createStarterProject({
  workspaceId,
  name,
  slug,
  tasks,
}: {
  workspaceId: string;
  name: string;
  slug: string;
  tasks: TaskToImport[];
}) {
  const { id } = await createProject({
    name,
    slug,
    workspaceId,
    icon: "Layout",
  });
  // The project already exists even if the import response never arrives.
  try {
    const { results } = await importTasks(id, tasks);
    return { id, results };
  } catch {
    return { id, results: null };
  }
}
