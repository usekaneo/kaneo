const ISO_DATE_PATTERN =
  /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

// Require a strict YYYY-MM-DD prefix (and optional ISO time/offset) before
// calling Date so non-padded dates like 2026-2-31 cannot bypass the calendar
// check and silently roll over into March.
export function parseValidDate(value: string) {
  const trimmed = value.trim();
  const day = ISO_DATE_PATTERN.exec(trimmed)?.[1];
  if (!day) return null;
  const calendar = new Date(day);
  if (
    !Number.isFinite(calendar.getTime()) ||
    calendar.toISOString().slice(0, 10) !== day
  )
    return null;
  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}
