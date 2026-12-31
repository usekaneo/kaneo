import { afterEach, expect, it, vi } from "vite-plus/test";
import { invitationExpirySeconds } from "./invitation-expiry-seconds";

const DAY = 24 * 60 * 60;

afterEach(() => vi.unstubAllEnvs());

it.each([
  { value: undefined, days: 2 },
  { value: "", days: 2 },
  { value: "30", days: 30 },
  { value: "365", days: 365 },
  { value: "366", days: 2 },
  { value: "100000001", days: 2 },
  { value: "0", days: 2 },
  { value: "-1", days: 2 },
  { value: "1.5", days: 2 },
  { value: "30d", days: 2 },
])("uses $days days for INVITATION_EXPIRY_DAYS=$value", ({ value, days }) => {
  vi.stubEnv("INVITATION_EXPIRY_DAYS", value);
  expect(invitationExpirySeconds()).toBe(days * DAY);
});
