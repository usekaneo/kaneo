import type { publicUrls } from "./public-urls";

const MAX_NAME_LENGTH = 34;

export function buildManifest(
  urls: NonNullable<ReturnType<typeof publicUrls>>,
  allowOtherAccounts: boolean,
) {
  return {
    name: `Kaneo ${urls.host}`.slice(0, MAX_NAME_LENGTH).trim(),
    url: urls.home,
    hook_attributes: { url: urls.webhook, active: true },
    redirect_url: urls.setupReturn,
    callback_urls: [urls.accountCallback],
    public: allowOtherAccounts,
    default_permissions: {
      issues: "write",
      pull_requests: "read",
      contents: "read",
      metadata: "read",
      // Lets GitHub sign-in read a verified email address.
      emails: "read",
    },
    default_events: [
      "issues",
      "issue_comment",
      "label",
      "pull_request",
      "push",
    ],
  };
}
