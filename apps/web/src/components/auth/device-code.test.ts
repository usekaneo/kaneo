import { expect, it } from "vite-plus/test";
import { formatDeviceCode, normalizeDeviceCode } from "./device-code";

it("normalizes pasted codes before displaying them for approval", () => {
  const code = normalizeDeviceCode(" wdjb- mjht ");
  expect(code).toBe("WDJBMJHT");
  expect(formatDeviceCode(code)).toBe("WDJB-MJHT");
});

it("groups six-character codes and leaves short input alone", () => {
  expect(formatDeviceCode("ABC123")).toBe("ABC-123");
  expect(formatDeviceCode("ABCDE")).toBe("ABCDE");
});
