import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import {
  CUSTOM_OAUTH_CALLBACK_URL,
  signInWithCustomOAuth,
} from "./helpers/custom-oauth";
import { resetTestDatabase } from "./helpers/database";
import { insertFixture } from "./helpers/fixtures";

vi.hoisted(() => {
  process.env.CUSTOM_OAUTH_CLIENT_ID = "kaneo-test";
  process.env.CUSTOM_OAUTH_CLIENT_SECRET = "kaneo-test-secret";
  process.env.CUSTOM_OAUTH_AUTHORIZATION_URL =
    "https://idp.example.com/authorize";
  process.env.CUSTOM_OAUTH_TOKEN_URL = "https://idp.example.com/token";
});

async function signInAsExistingUser(
  claims: Record<string, unknown>,
  localEmailVerified = true,
) {
  await insertFixture(schema.userTable, {
    id: "existing-user",
    email: "jane@example.com",
    emailVerified: localEmailVerified,
    name: "Jane Local",
  });
  const { app } = createApp();
  const response = await signInWithCustomOAuth(app, {
    sub: "entra-subject",
    email: "jane@example.com",
    name: "Jane Provider",
    ...claims,
  });
  return {
    location: response.headers.get("location") ?? "",
    accounts: await db
      .select({
        userId: schema.accountTable.userId,
        accountId: schema.accountTable.accountId,
      })
      .from(schema.accountTable),
  };
}

beforeEach(async () => {
  await resetTestDatabase();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("custom OAuth verified email claim", () => {
  it("links an existing account when the configured claim confirms the email", async () => {
    vi.stubEnv("CUSTOM_OAUTH_EMAIL_VERIFIED_CLAIM", "xms_edov");

    const { location, accounts } = await signInAsExistingUser({
      xms_edov: true,
    });

    expect(location).toBe(CUSTOM_OAUTH_CALLBACK_URL);
    expect(accounts).toEqual([
      { userId: "existing-user", accountId: "entra-subject" },
    ]);
  });

  it.each([
    ["the configured claim is false", "xms_edov", { xms_edov: false }, true],
    ["the configured claim is missing", "xms_edov", {}, true],
    [
      "only email_verified confirms the email",
      "xms_edov",
      { email_verified: true },
      true,
    ],
    ["no claim is configured", "", { xms_edov: true }, true],
    ["the local email is unverified", "xms_edov", { xms_edov: true }, false],
  ])("refuses to link when %s", async (_, claim, claims, localVerified) => {
    vi.stubEnv("CUSTOM_OAUTH_EMAIL_VERIFIED_CLAIM", claim);

    const { location, accounts } = await signInAsExistingUser(
      claims,
      localVerified,
    );

    expect(location).toContain("error=account_not_linked");
    expect(accounts).toEqual([]);
  });

  it("keeps using email_verified by default", async () => {
    const { location, accounts } = await signInAsExistingUser({
      email_verified: true,
    });

    expect(location).toBe(CUSTOM_OAUTH_CALLBACK_URL);
    expect(accounts).toHaveLength(1);
  });
});
