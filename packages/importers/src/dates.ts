export function toIsoDate(
  value: string | null | undefined,
): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  const raw = value.trim();
  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) return undefined;

  // Date rolls February 30 into March. Check the written day separately
  // because converting a valid offset timestamp to UTC can also change it.
  const day = /^\d{4}-\d{2}-\d{2}/.exec(raw)?.[0];
  const iso = parsed.toISOString();
  if (day && !iso.startsWith(day)) {
    const calendar = new Date(day);
    if (
      !Number.isFinite(calendar.getTime()) ||
      !calendar.toISOString().startsWith(day)
    ) {
      return undefined;
    }
  }
  return iso;
}

function timestamp(value: string | null | undefined): number {
  return value ? Date.parse(value) || 0 : 0;
}

type DatedComment = { createdAt?: string | null };

export function byCreatedAt(a: DatedComment, b: DatedComment): number {
  return timestamp(a.createdAt) - timestamp(b.createdAt);
}
