import { isRecord, isStringList } from "./value-guards";

export type ApiErrorIssue = { path: string; message: string };

export type ApiErrorDetails = {
  code?: string;
  issues?: ApiErrorIssue[];
  missingPermissions?: string[];
};

function isIssueList(value: unknown): value is ApiErrorIssue[] {
  return (
    Array.isArray(value) &&
    value.every(
      (issue) =>
        isRecord(issue) &&
        typeof issue.path === "string" &&
        typeof issue.message === "string",
    )
  );
}

export function parseApiErrorBody(
  text: string,
): ({ message: string } & ApiErrorDetails) | null {
  if (!text) return null;

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(body)) return null;

  const message =
    typeof body.message === "string"
      ? body.message
      : typeof body.error === "string"
        ? body.error
        : null;
  if (message === null) return null;

  return {
    message,
    ...(typeof body.code === "string" ? { code: body.code } : {}),
    ...(isIssueList(body.issues) ? { issues: body.issues } : {}),
    ...(isStringList(body.missingPermissions)
      ? { missingPermissions: body.missingPermissions }
      : {}),
  };
}
