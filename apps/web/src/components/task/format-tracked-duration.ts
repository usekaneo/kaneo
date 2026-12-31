import type { TFunction } from "i18next";

export default function formatDuration(
  totalSeconds: number,
  t: TFunction,
): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  if (seconds < 60) {
    return t("tasks:timeTracking.durationSeconds", { seconds });
  }
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0
    ? t("tasks:timeTracking.durationHoursMinutes", { hours, minutes })
    : t("tasks:timeTracking.durationMinutes", { minutes });
}
