// Date accepts February 30 and silently carries it into March. Check the
// written calendar day independently of any time or UTC offset that follows.
export function parseValidDate(value: string) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  const day = /^\d{4}-\d{2}-\d{2}/.exec(value.trim())?.[0];
  if (day) {
    const calendar = new Date(day);
    if (
      !Number.isFinite(calendar.getTime()) ||
      calendar.toISOString().slice(0, 10) !== day
    )
      return null;
  }
  return parsed;
}
