import type { NotificationTask } from "./task";

export function taskLabel(task: NotificationTask) {
  const key = task.number !== null ? `#${task.number}` : "Task update";
  return `${key} ${task.title}`;
}

export function escapeText(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function fieldLabel(value: string | null) {
  if (!value) return "Unknown";
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function truncate(value: string, maxLength: number) {
  return value.length <= maxLength
    ? value
    : `${value.slice(0, maxLength - 1)}…`;
}
