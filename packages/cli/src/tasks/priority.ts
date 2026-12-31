export const PRIORITIES = [
  "no-priority",
  "low",
  "medium",
  "high",
  "urgent",
] as const;
export type Priority = (typeof PRIORITIES)[number];
