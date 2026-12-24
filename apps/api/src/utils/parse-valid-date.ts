// Date accepts February 30 and silently carries it into March. Check the
// written calendar day independently of any time or UTC offset that follows.
export function parseValidDate(value: string) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  const written = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value.trim());
  if (written) {
    const [, year = "", month = "", date = ""] = written;
    const day = `${year}-${month.padStart(2, "0")}-${date.padStart(2, "0")}`;
    const calendar = new Date(day);
    if (
      !Number.isFinite(calendar.getTime()) ||
      calendar.toISOString().slice(0, 10) !== day
    )
      return null;
  }
  return parsed;
}
