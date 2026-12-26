import { type DueDate, displayDueDate } from "../tasks/due-date.js";
import { calendarDate, calendarDaysBetween } from "./calendar.js";
import type { Segment } from "./cell.js";
import type { Style } from "./theme.js";
import type { Ui } from "./ui.js";

export function taskCount(count: number | null, empty = "0 tasks"): string {
  if (count === null) return "";
  if (count === 0) return empty;
  return count === 1 ? "1 task" : `${count} tasks`;
}

export function ticketId(
  projectSlug: string,
  number: number | null,
): string | null {
  return number === null ? null : `${projectSlug.toUpperCase()}-${number}`;
}

export function statusStyle(ui: Ui, slug: string, isFinal: boolean): Style {
  if (isFinal || slug === "done") return ui.theme.done;
  if (slug === "in-progress") return ui.theme.progress;
  if (slug === "in-review") return ui.theme.review;
  if (slug === "to-do" || slug === "todo" || slug === "backlog")
    return ui.theme.todo;
  return ui.theme.muted;
}

export function statusDot(ui: Ui, slug: string, isFinal: boolean): Segment {
  return { text: ui.glyphs.dot, style: statusStyle(ui, slug, isFinal) };
}

export const PRIORITY_LABELS = new Map([
  ["urgent", "Urgent"],
  ["high", "High"],
  ["medium", "Medium"],
  ["low", "Low"],
]);

export function prioritySegments(ui: Ui, priority: string): Segment[] {
  const label = PRIORITY_LABELS.get(priority);
  if (!label) return [];
  const { glyphs, theme } = ui;
  const style =
    priority === "urgent"
      ? theme.danger
      : priority === "high" || priority === "medium"
        ? theme.warning
        : theme.info;
  const glyph = glyphs.priority[priority as keyof typeof glyphs.priority];
  return [
    { text: `${glyph} `, style },
    { text: label, style },
  ];
}

export function formatDue(
  due: Date,
  now: Date,
  days = calendarDaysBetween(due, now),
): string {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days < 7) {
    return due.toLocaleDateString("en-US", { weekday: "short" });
  }
  return calendarDate(due, now);
}

export function dueSegments(
  ui: Ui,
  { dueDate, dueDateTimeZone }: DueDate,
  done: boolean,
  now: Date,
): Segment[] {
  if (!dueDate) return [];
  const due = displayDueDate(dueDate, dueDateTimeZone);
  if (Number.isNaN(due.getTime())) return [];
  const reference = dueDateTimeZone
    ? displayDueDate(now.toISOString(), dueDateTimeZone)
    : now;
  const days = calendarDaysBetween(due, reference);
  const style = done
    ? ui.theme.muted
    : days < 0
      ? ui.theme.danger
      : days === 0
        ? ui.theme.warning
        : undefined;
  const prefix = ui.glyphs.due ? `${ui.glyphs.due} ` : "";
  return [{ text: `${prefix}${formatDue(due, reference, days)}`, style }];
}
