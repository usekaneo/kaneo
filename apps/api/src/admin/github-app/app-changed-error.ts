import { ApiError } from "../../errors/api-error";

export function appChangedError() {
  return new ApiError(409, {
    code: "GITHUB_APP_CHANGED",
    message: "The GitHub App changed. Reload and try again.",
  });
}
