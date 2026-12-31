import { api } from "@/lib/api/endpoints";

export async function loadMoveTargets(workspaceId: string, projectId: string) {
  const list = await api.projects(workspaceId);
  return list
    .filter((p) => p.id !== projectId && !p.archivedAt)
    .map((p) => ({ value: p.id, label: p.name, hint: p.slug.toUpperCase() }));
}
