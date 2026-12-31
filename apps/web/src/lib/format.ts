import { parseISO } from "date-fns";
import { i18n } from "./i18n";

type DateInput = Date | string | number;

function toDate(input: DateInput) {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return parseISO(input);
  }
  return input instanceof Date ? input : new Date(input);
}

function getLocale(locale?: string) {
  return locale || i18n.resolvedLanguage || i18n.language || "en-US";
}

const collators = new Map<string, Intl.Collator>();

export function localeCompareSort(a: string, b: string, locale?: string) {
  const key = getLocale(locale);
  let collator = collators.get(key);
  if (!collator) {
    collator = new Intl.Collator(key, {
      sensitivity: "base",
      numeric: true,
    });
    collators.set(key, collator);
  }
  return collator.compare(a, b);
}

export function formatDate(
  value: DateInput,
  options?: Intl.DateTimeFormatOptions,
  locale?: string,
) {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(getLocale(locale), options).format(date);
}

// DateTimeFormat captures the system time zone. Share one formatter per
// preset while rendering rows, then let the next batch pick up zone changes.
function reuseFormatter<T>(create: (locale: string) => T) {
  let cached: { locale: string; formatter: T } | undefined;
  return (locale?: string) => {
    const key = getLocale(locale);
    if (cached?.locale === key) return cached.formatter;

    const formatter = create(key);
    if (!cached) {
      queueMicrotask(() => {
        cached = undefined;
      });
    }
    cached = { locale: key, formatter };
    return formatter;
  };
}

function datePreset(options: Intl.DateTimeFormatOptions) {
  const getFormatter = reuseFormatter(
    (locale) => new Intl.DateTimeFormat(locale, options),
  );
  return (value: DateInput, locale?: string) => {
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) return "";
    return getFormatter(locale).format(date);
  };
}

export const formatDateShort = datePreset({
  month: "short",
  day: "numeric",
});

export const formatDateMedium = datePreset({
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** Locale-aware full date and time (for tooltips next to relative labels like "yesterday"). */
export const formatDateTime = datePreset({
  dateStyle: "medium",
  timeStyle: "short",
});

const getRelativeFormatter = reuseFormatter(
  (locale) => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }),
);

export function formatRelativeTime(
  value: DateInput,
  locale?: string,
  now = new Date(),
) {
  const target = toDate(value);
  const diffMs = target.getTime() - now.getTime();
  if (!Number.isFinite(diffMs)) return "";
  const diffSeconds = Math.round(diffMs / 1000);
  const absSeconds = Math.abs(diffSeconds);

  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 60 * 60 * 24 * 365],
    ["month", 60 * 60 * 24 * 30],
    ["week", 60 * 60 * 24 * 7],
    ["day", 60 * 60 * 24],
    ["hour", 60 * 60],
    ["minute", 60],
    ["second", 1],
  ];

  const formatter = getRelativeFormatter(locale);

  for (const [unit, unitSeconds] of units) {
    if (absSeconds >= unitSeconds || unit === "second") {
      return formatter.format(Math.round(diffSeconds / unitSeconds), unit);
    }
  }

  return formatter.format(0, "second");
}
