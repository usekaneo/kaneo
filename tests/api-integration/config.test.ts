import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { createApp } from "../../apps/api/src/index";
import { resetTestDatabase } from "./helpers/database";

describe("API integration: config", () => {
  beforeAll(resetTestDatabase);
  afterEach(() => vi.unstubAllEnvs());

  it("returns cloud mode when enabled", async () => {
    vi.stubEnv("KANEO_CLOUD", "true");
    const response = await createApp().app.request("/api/config");
    expect(response.status).toBe(200);
    expect(await response.json()).toHaveProperty("isCloud", true);
  });

  it("returns the public config shape", async () => {
    vi.stubEnv("KANEO_CLOUD", undefined);
    vi.stubEnv("S3_ENDPOINT", "");
    vi.stubEnv("S3_BUCKET", "");
    const { app } = createApp();

    const response = await app.request("/api/config");

    expect(response.status).toBe(200);
    const payload = (await response.json()) as Record<string, unknown>;

    expect(payload).toMatchObject({
      isCloud: false,
      hasImageUploads: false,
      disableRegistration: false,
      disablePasswordRegistration: false,
      disableEmailOtpSignIn: true,
      disableLoginForm: false,
      customOAuthName: null,
      customOAuthAutoLogin: false,
      customOAuthManagedProfileFields: [],
      customOAuthAccountUrl: null,
      isDemoMode: false,
      hasGuestAccess: true,
    });
    expect(payload).toSatisfy((value: Record<string, unknown>) =>
      [
        "hasSmtp",
        "hasGithubSignIn",
        "hasGoogleSignIn",
        "hasDiscordSignIn",
        "hasCustomOAuth",
      ].every((key) => typeof value[key] === "boolean"),
    );
  });

  it("reports configured image storage on a self-hosted instance", async () => {
    vi.stubEnv("KANEO_CLOUD", "false");
    vi.stubEnv("S3_ENDPOINT", "https://s3.example.com");
    vi.stubEnv("S3_BUCKET", "kaneo");
    const response = await createApp().app.request("/api/config");
    expect(await response.json()).toMatchObject({
      isCloud: false,
      hasImageUploads: true,
    });
  });

  it("reports trimmed OAuth branding, managed profile fields and the provider account page", async () => {
    vi.stubEnv("CUSTOM_OAUTH_NAME", "  Authentik ");
    vi.stubEnv("CUSTOM_OAUTH_MANAGED_PROFILE_FIELDS", " Locale,name ");
    vi.stubEnv(
      "CUSTOM_OAUTH_ACCOUNT_URL",
      "https://keycloak.example.com/realms/acme/account",
    );
    const response = await createApp().app.request("/api/config");
    expect(await response.json()).toMatchObject({
      customOAuthName: "Authentik",
      customOAuthManagedProfileFields: ["name", "locale"],
      customOAuthAccountUrl: "https://keycloak.example.com/realms/acme/account",
    });
  });
});
