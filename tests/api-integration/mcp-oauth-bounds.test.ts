import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db from "../../apps/api/src/database";
import { mcpOauthStateTable } from "../../apps/api/src/database/schema";
import mcp from "../../apps/api/src/mcp";
import {
  createAuthorizationRequest,
  getAuthorizationRequest,
  registerClient,
} from "../../apps/api/src/mcp/oauth";
import { OAUTH_STATE_LIMITS } from "../../apps/api/src/mcp/oauth-store";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";

const redirectUri = "https://client.example/callback";
const challenge = createHash("sha256")
  .update("test-verifier")
  .digest("base64url");
beforeEach(resetTestDatabase);
function total(kind: string) {
  return db.$count(mcpOauthStateTable, eq(mcpOauthStateTable.kind, kind));
}
function post(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return mcp.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("MCP OAuth HTTP resource bounds", () => {
  it.each([
    [
      "too many redirect URIs",
      { redirect_uris: Array.from({ length: 11 }, () => redirectUri) },
    ],
    [
      "an oversized client name",
      { redirect_uris: [redirectUri], client_name: "x".repeat(101) },
    ],
    [
      "an oversized redirect URI",
      { redirect_uris: [`https://example.com/${"x".repeat(2048)}`] },
    ],
  ])("rejects %s without storing the client", async (_, body) => {
    expect((await post("/mcp/register", body)).status).toBe(400);
    expect(await total("client")).toBe(0);
  });

  it("rejects a large actual body even with a misleading Content-Length", async () => {
    const response = await post(
      "/mcp/register",
      { redirect_uris: [redirectUri], ignored: "x".repeat(33 * 1024) },
      { "content-length": "1" },
    );
    expect(response.status).toBe(413);
    expect(await total("client")).toBe(0);
  });

  it("bounds authorization fields and the raw URL before any request row is created", async () => {
    const client = await registerClient({ redirectUris: [redirectUri] });
    for (const [field, value, status] of [
      ["state", "s".repeat(9000), 414],
      ["code_challenge", "x".repeat(44), 400],
      ["client_id", "x".repeat(129), 400],
    ] as const) {
      const query = new URLSearchParams({
        response_type: "code",
        client_id: client.clientId,
        redirect_uri: redirectUri,
        code_challenge: challenge,
        code_challenge_method: "S256",
        [field]: value,
      });
      expect((await mcp.request(`/mcp/authorize?${query}`)).status).toBe(
        status,
      );
    }
    expect(await total("request")).toBe(0);
  });

  it.each([true, false])(
    "returns long opaque state unchanged after consent (approved=%s)",
    async (approved) => {
      const { user } = await createWorkspaceMember();
      mockAuthenticatedSession(user);
      const client = await registerClient({ redirectUris: [redirectUri] });
      const state = `${"s".repeat(6000)}+/%=& ü`;
      const query = new URLSearchParams({
        response_type: "code",
        client_id: client.clientId,
        redirect_uri: redirectUri,
        code_challenge: challenge,
        code_challenge_method: "S256",
        state,
      });
      const response = await mcp.request(`/mcp/authorize?${query}`);
      expect(response.status).toBe(302);
      expect(await total("request")).toBe(1);
      const consentUrl = new URL(response.headers.get("location")!);
      const id = consentUrl.searchParams.get("request_id");
      expect(await getAuthorizationRequest(id!)).toHaveProperty("state", state);

      const decision = await post(
        `/mcp/authorize/request/${id}`,
        { approved },
        { origin: "http://localhost:5173" },
      );
      expect(decision.status).toBe(200);
      const result = await decision.json();
      const redirect = new URL(result.redirect);
      expect(redirect.searchParams.get("state")).toBe(state);
      expect(redirect.searchParams.has("code")).toBe(approved);
      expect(redirect.searchParams.get("error")).toBe(
        approved ? null : "access_denied",
      );
      expect(await getAuthorizationRequest(id!)).toBeNull();
    },
  );

  it("returns a retryable error and reuses the expired registration counter", async () => {
    await db.insert(mcpOauthStateTable).values({
      kind: "rate",
      key: "client",
      payload: { count: OAUTH_STATE_LIMITS.client.perMinute },
      expiresAt: new Date(Date.now() + 60_000),
    });
    const register = () =>
      post("/mcp/register", { redirect_uris: [redirectUri] });
    const response = await register();
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await response.json()).toHaveProperty(
      "error",
      "temporarily_unavailable",
    );
    expect(await total("client")).toBe(0);
    await db
      .update(mcpOauthStateTable)
      .set({ expiresAt: new Date(0) })
      .where(eq(mcpOauthStateTable.kind, "rate"));
    expect((await register()).status).toBe(200);
    expect(await total("rate")).toBe(1);
    expect(await total("client")).toBe(1);
  });

  it("allows retrying consent after capacity recovers without issuing multiple codes", async () => {
    const { user } = await createWorkspaceMember();
    mockAuthenticatedSession(user);
    const client = await registerClient({ redirectUris: [redirectUri] });
    const id = await createAuthorizationRequest({
      clientId: client.clientId,
      codeChallenge: challenge,
      redirectUri,
    });
    await db.insert(mcpOauthStateTable).values({
      kind: "rate",
      key: "code",
      payload: { count: OAUTH_STATE_LIMITS.code.perMinute },
      expiresAt: new Date(Date.now() + 60_000),
    });
    const approve = () =>
      post(
        `/mcp/authorize/request/${id}`,
        { approved: true },
        { origin: "http://localhost:5173" },
      );
    expect((await approve()).status).toBe(429);
    expect(await getAuthorizationRequest(id)).not.toBeNull();
    await db
      .delete(mcpOauthStateTable)
      .where(
        and(
          eq(mcpOauthStateTable.kind, "rate"),
          eq(mcpOauthStateTable.key, "code"),
        ),
      );
    expect((await approve()).status).toBe(200);
    expect(await getAuthorizationRequest(id)).toBeNull();
    expect((await approve()).status).toBe(404);
    expect(await total("code")).toBe(1);
  });

  it.each([
    null,
    [],
    {
      grant_type: "authorization_code",
      code: {},
      client_id: "x",
      code_verifier: "x",
      redirect_uri: redirectUri,
    },
  ])("returns 400 for malformed token inputs: %j", async (input) => {
    expect((await post("/mcp/token", input)).status).toBe(400);
  });
});
