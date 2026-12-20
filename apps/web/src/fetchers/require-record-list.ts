// Reject malformed successes before they replace cached data. A real empty
// list is authoritative, while a failed refresh must keep the previous list.
export function requireRecordList<T extends { id: string }>(data: T[]): T[];
export function requireRecordList<T extends object>(
  data: T[],
  valid: (row: T) => boolean,
): T[];
export function requireRecordList<T extends object>(
  data: T[],
  valid: (row: T) => boolean = (row) =>
    "id" in row && typeof row.id === "string",
): T[] {
  if (
    !Array.isArray(data) ||
    !data.every(
      (row) =>
        row !== null &&
        typeof row === "object" &&
        !Array.isArray(row) &&
        valid(row),
    )
  ) {
    throw new Error("Invalid list response");
  }
  return data;
}

export function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}
