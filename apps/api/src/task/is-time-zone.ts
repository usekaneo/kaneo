const namedZones = new Set(["UTC", ...Intl.supportedValuesOf("timeZone")]);

// Intl also accepts numeric offsets, System V names and old aliases that
// PostgreSQL may reject or interpret differently in AT TIME ZONE.
export function canonicalTimeZone(value: string) {
  if (namedZones.has(value)) return value;
  if (/^[+-]/.test(value)) return null;
  try {
    const zone = new Intl.DateTimeFormat("en-US", {
      timeZone: value,
    }).resolvedOptions().timeZone;
    return namedZones.has(zone) || /^Etc\/GMT[+-]\d+$/.test(zone) ? zone : null;
  } catch {
    return null;
  }
}

export function isTimeZone(value: string) {
  return canonicalTimeZone(value) !== null;
}
