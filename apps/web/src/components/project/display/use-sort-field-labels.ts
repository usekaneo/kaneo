import { useTranslation } from "react-i18next";
import type { SortField } from "@/lib/sort-tasks";

export function useSortFieldLabels(): Record<SortField, string> {
  const { t } = useTranslation();
  return {
    position: t("tasks:sort.fields.position"),
    createdAt: t("tasks:sort.fields.createdAt"),
    updatedAt: t("tasks:sort.fields.updatedAt"),
    priority: t("tasks:sort.fields.priority"),
    startDate: t("tasks:sort.fields.startDate"),
    dueDate: t("tasks:sort.fields.dueDate"),
    title: t("tasks:sort.fields.title"),
    number: t("tasks:sort.fields.number"),
  };
}
