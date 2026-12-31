import { api } from "@/lib/api/endpoints";
import type { RelatedTask } from "@/lib/api/types";
import { i18n } from "@/lib/i18n";
import { inPositionOrder } from "@/lib/in-position-order";
import { STATUS_ARCHIVED, STATUS_PLANNED } from "@/lib/style";

export async function toggleSubtaskCompletion(sub: RelatedTask) {
  if (sub.status === STATUS_ARCHIVED) return;
  const columns = inPositionOrder(await api.columns(sub.projectId));
  // The status endpoint accepts a slug, so it cannot target a duplicate.
  const counts = new Map<string, number>();
  for (const { slug } of columns) {
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  if (!sub.isCompleted) columns.reverse();
  const target = columns.find(
    ({ isFinal, slug }) =>
      isFinal === !sub.isCompleted &&
      slug.trim() &&
      slug !== STATUS_ARCHIVED &&
      slug !== STATUS_PLANNED &&
      counts.get(slug) === 1,
  );
  if (!target) throw new Error(i18n.t("tasks:subtasks.noCompletionColumn"));
  await api.updateStatus(sub.id, target.slug);
}
