import { expect, it } from "vite-plus/test";
import { maskWebhookUrl } from "./mask-webhook-url";

const credentialedUrl = new URL(
  "https://hooks.example.com:8443/services/team/channel/abcdefgh1234?token=query#secret",
);
credentialedUrl.username = "user";
credentialedUrl.password = "password";

it.each([
  [
    "drops credentials, query strings, and fragments",
    credentialedUrl.href,
    "https://hooks.example.com:8443/services/team/channel/abcd…1234",
  ],
  [
    "masks an eight-character token in full",
    "https://hooks.example.com/hooks/abcdefgh/",
    "https://hooks.example.com/hooks/••••",
  ],
  [
    "masks a single path segment without inserting another slash",
    "https://hooks.example.com/abcdefgh1234",
    "https://hooks.example.com/abcd…1234",
  ],
  ["uses the fallback for malformed input", "not a URL", "Configured"],
])("%s", (_description, url, expected) => {
  expect(maskWebhookUrl(url)).toBe(expected);
});
