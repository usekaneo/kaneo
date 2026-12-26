import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getCalendarLabels } from "@/fetchers/calendar-feed";

export function useCalendarLabels(
  projectId: string,
  workspaceId: string,
  enabled = true,
) {
  const { t } = useTranslation();
  return useQuery({
    enabled: enabled && Boolean(workspaceId),
    queryKey: ["labels", workspaceId, "calendar", projectId],
    queryFn: () => getCalendarLabels(projectId),
    select: (labels) =>
      labels.map(({ id, name, color, scope }) => ({
        id,
        name:
          scope === "project"
            ? t("settings:calendarFeeds.projectLabel", { name })
            : name,
        color,
      })),
  });
}
