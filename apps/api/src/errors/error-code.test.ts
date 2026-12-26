import { describe, expect, it } from "vite-plus/test";
import { errorCodeForStatus } from "./error-code";

describe("errorCodeForStatus", () => {
  it.each([
    [402, "PAYMENT_REQUIRED"],
    [403, "FORBIDDEN"],
    [408, "REQUEST_TIMEOUT"],
    [413, "PAYLOAD_TOO_LARGE"],
    [414, "URI_TOO_LONG"],
    [422, "UNPROCESSABLE_ENTITY"],
    [502, "BAD_GATEWAY"],
  ])("maps %i to %s", (status, code) => {
    expect(errorCodeForStatus(status)).toBe(code);
  });
});
