import { describe, expect, it } from "vite-plus/test";
import { type FailedResponse, toApiFailure } from "./to-api-failure.js";

function failed(
  status: number,
  overrides: Partial<FailedResponse> = {},
): FailedResponse {
  return {
    status,
    body: { message: "boom", code: null, missingPermissions: [] },
    retryAfterSeconds: null,
    tokenSource: "profile",
    apiUrl: "https://cloud.kaneo.app",
    ...overrides,
  };
}

describe("toApiFailure", () => {
  it("recognizes session-only routes", () => {
    expect(
      toApiFailure(
        failed(403, {
          body: {
            message: "A user session is required",
            code: null,
            missingPermissions: [],
          },
        }),
      )._tag,
    ).toBe("SessionRequired");
    expect(
      toApiFailure(
        failed(403, {
          body: {
            message: "Nope",
            code: "SESSION_REQUIRED",
            missingPermissions: [],
          },
        }),
      )._tag,
    ).toBe("SessionRequired");
  });

  it("maps conflicts, invalid requests and server errors", () => {
    expect(toApiFailure(failed(409))._tag).toBe("Conflict");
    expect(toApiFailure(failed(400))._tag).toBe("InvalidRequest");
    expect(toApiFailure(failed(503))._tag).toBe("ServerError");
  });
});
