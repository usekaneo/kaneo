import i18n from "i18next";
import type { TaskAssignee } from "@/types/task";

/** "Ada, Ben, Cleo" in the user's language. */
export function formatAssigneeNames(assignees: TaskAssignee[]): string {
  const names = assignees.map(
    (assignee) => assignee.name || i18n.t("common:people.someone"),
  );
  const locale = i18n.resolvedLanguage || i18n.language || "en-US";
  return new Intl.ListFormat(locale, {
    type: "unit",
    style: "short",
  }).format(names);
}
