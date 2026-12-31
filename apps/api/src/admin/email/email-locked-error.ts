import { ApiError } from "../../errors/api-error";

export function emailLockedError() {
  return new ApiError(409, {
    code: "SETTING_LOCKED_BY_ENV",
    message: "An environment variable sets this option.",
  });
}
