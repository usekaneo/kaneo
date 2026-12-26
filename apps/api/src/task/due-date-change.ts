import { dueDateExpiration } from "./due-date-expiration";

type DueDate = {
  dueDate?: Date | null;
  dueDateTimeZone?: string | null;
};

export function dueDateChanged(before: DueDate, after: DueDate) {
  return (
    before.dueDate?.getTime() !== after.dueDate?.getTime() ||
    (before.dueDateTimeZone ?? null) !== (after.dueDateTimeZone ?? null)
  );
}

export function shouldResetDueDateReminders(before: DueDate, after: DueDate) {
  // Picking the same instant on a legacy task supplies the missing zone.
  // Do not resend a reminder already delivered for that selection.
  if (!before.dueDateTimeZone || !before.dueDate || !after.dueDate) {
    return before.dueDate?.getTime() !== after.dueDate?.getTime();
  }
  if (!dueDateChanged(before, after)) return false;
  return (
    dueDateExpiration(before.dueDate, before.dueDateTimeZone).getTime() !==
    dueDateExpiration(after.dueDate, after.dueDateTimeZone).getTime()
  );
}

export function dueDateActivityData(before: DueDate, after: DueDate) {
  return {
    oldDueDate: before.dueDate?.toISOString() ?? null,
    newDueDate: after.dueDate?.toISOString() ?? null,
    ...(before.dueDateTimeZone && {
      oldDueDateTimeZone: before.dueDateTimeZone,
    }),
    ...(after.dueDateTimeZone && { newDueDateTimeZone: after.dueDateTimeZone }),
  };
}
