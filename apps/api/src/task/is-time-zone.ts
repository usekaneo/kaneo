// Intl.supportedValuesOf lists canonical zones only; browsers may report
// aliases such as Etc/UTC, which are just as usable.
export function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
