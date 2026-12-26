import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { normalizeGiteaBaseUrl } from "../../../apps/api/src/plugins/gitea/config";
import { giteaFetch } from "../../../apps/api/src/plugins/gitea/utils/gitea-api";

describe("normalizeGiteaBaseUrl", () => {
  it("preserves an instance subpath and strips its trailing slash", () => {
    expect(normalizeGiteaBaseUrl("https://git.example/sub/")).toBe(
      "https://git.example/sub",
    );
  });

  it("rejects a query or fragment that would hijack the request path", () => {
    expect(() => normalizeGiteaBaseUrl("http://example.com/?x=1")).toThrow(
      /query, fragment, or credentials/,
    );
    expect(() => normalizeGiteaBaseUrl("http://example.com/#frag")).toThrow(
      /query, fragment, or credentials/,
    );
  });

  it("strips a bare trailing # so the api path cannot be truncated", () => {
    expect(
      normalizeGiteaBaseUrl(
        "http://169.254.169.254/latest/meta-data/iam/security-credentials/role#",
      ),
    ).toBe(
      "http://169.254.169.254/latest/meta-data/iam/security-credentials/role",
    );
  });

  it("rejects embedded credentials and non-http schemes", () => {
    expect(() => normalizeGiteaBaseUrl("http://user:pass@example.com")).toThrow(
      /query, fragment, or credentials/,
    );
    expect(() => normalizeGiteaBaseUrl("file:///etc/passwd")).toThrow(
      /must use http or https/,
    );
  });
});

afterEach(() => vi.unstubAllEnvs());

it.each(["https://localhost:1337", "http://[::ffff:127.0.0.1]"])(
  "blocks giteaFetch to %s before sending credentials",
  async (target) => {
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", undefined);
    await expect(giteaFetch(target, "token", "/user")).rejects.toThrow(
      /non-routable/,
    );
  },
);
