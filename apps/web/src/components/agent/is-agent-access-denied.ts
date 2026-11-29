import { HttpError } from "@/lib/http-error";

export function isAgentAccessDenied(error: unknown) {
  return (
    error instanceof HttpError && (error.status === 403 || error.status === 404)
  );
}
