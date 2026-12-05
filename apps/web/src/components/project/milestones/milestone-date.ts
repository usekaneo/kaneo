/** The yyyy-mm-dd value of a stored milestone date, read as a calendar day. */
export function milestoneDateValue(value: string | null | undefined) {
  return value ? value.slice(0, 10) : "";
}
