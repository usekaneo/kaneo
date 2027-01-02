import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  assertCustomOAuthEnv,
  parseCustomOAuthAccountUrl,
  parseEmailVerifiedClaim,
  parseManagedProfileFields,
} from "../../../apps/api/src/utils/custom-oauth-env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parseManagedProfileFields", () => {
  it("ignores blank entries", () => {
    expect(parseManagedProfileFields(" , ,")).toEqual([]);
  });

  it("trims, deduplicates and orders fields regardless of case or blanks", () => {
    expect(parseManagedProfileFields(" Locale ,IMAGE,, name,NAME ")).toEqual([
      "name",
      "image",
      "locale",
    ]);
  });
});

describe("parseCustomOAuthAccountUrl", () => {
  it("treats whitespace as unset", () => {
    expect(parseCustomOAuthAccountUrl("  ")).toBeNull();
  });

  it.each([
    [
      " https://keycloak.example.com/realms/acme/account ",
      "https://keycloak.example.com/realms/acme/account",
    ],
    ["http://id.example.com", "http://id.example.com/"],
  ])("accepts %o", (value, expected) => {
    expect(parseCustomOAuthAccountUrl(value)).toBe(expected);
  });

  it("rejects executable account URLs", () => {
    expect(() => parseCustomOAuthAccountUrl("javascript:alert(1)")).toThrow(
      "CUSTOM_OAUTH_ACCOUNT_URL",
    );
  });
});

describe("parseEmailVerifiedClaim", () => {
  it("treats whitespace as unset", () => {
    expect(parseEmailVerifiedClaim("  ")).toBeNull();
  });

  it("trims the claim name", () => {
    expect(parseEmailVerifiedClaim(" xms_edov ")).toBe("xms_edov");
  });
});

describe("assertCustomOAuthEnv", () => {
  beforeEach(() => {
    vi.stubEnv("CUSTOM_OAUTH_MANAGED_PROFILE_FIELDS", "");
    vi.stubEnv("CUSTOM_OAUTH_ACCOUNT_URL", "");
  });

  it("accepts unset settings", () => {
    expect(() => assertCustomOAuthEnv()).not.toThrow();
  });

  it.each([
    ["CUSTOM_OAUTH_MANAGED_PROFILE_FIELDS", "name, email"],
    ["CUSTOM_OAUTH_ACCOUNT_URL", "/realms/acme/account"],
  ])("refuses an invalid %s", (key, value) => {
    vi.stubEnv(key, value);
    expect(() => assertCustomOAuthEnv()).toThrow(key);
  });
});
