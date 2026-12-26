import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  foundingCutoff,
  isBillingEnabled,
  planForProductId,
  productIdFor,
  trialDays,
} from "../../../apps/api/src/billing/config";

beforeEach(() => {
  for (const key of [
    "KANEO_CLOUD",
    "CREEM_API_KEY_FILE",
    "CREEM_WEBHOOK_SECRET_FILE",
    "CREEM_PRODUCT_PERSONAL_MONTHLY",
    "CREEM_PRODUCT_PERSONAL_ANNUAL",
    "CREEM_PRODUCT_TEAM_MONTHLY",
    "CREEM_PRODUCT_TEAM_ANNUAL",
    "BILLING_TRIAL_DAYS",
    "BILLING_FOUNDING_CUTOFF",
  ]) {
    vi.stubEnv(key, undefined);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("billing config", () => {
  it("requires cloud mode and both billing credentials", () => {
    vi.stubEnv("CREEM_API_KEY", "key");
    vi.stubEnv("CREEM_WEBHOOK_SECRET", "secret");
    expect(isBillingEnabled()).toBe(false);

    vi.stubEnv("KANEO_CLOUD", "true");
    expect(isBillingEnabled()).toBe(true);

    vi.stubEnv("CREEM_WEBHOOK_SECRET", undefined);
    expect(isBillingEnabled()).toBe(false);
  });

  it("maps plan+interval to product id and back", () => {
    vi.stubEnv("CREEM_PRODUCT_PERSONAL_MONTHLY", "prod_pm");
    vi.stubEnv("CREEM_PRODUCT_TEAM_ANNUAL", "prod_ta");

    expect(productIdFor("personal", "monthly")).toBe("prod_pm");
    expect(productIdFor("team", "annual")).toBe("prod_ta");
    expect(productIdFor("personal", "annual")).toBeNull();

    expect(planForProductId("prod_pm")).toEqual({
      plan: "personal",
      interval: "monthly",
    });
    expect(planForProductId("prod_ta")).toEqual({
      plan: "team",
      interval: "annual",
    });
    expect(planForProductId("prod_unknown")).toBeNull();
  });

  it("defaults trial to 14 days and reads override", () => {
    expect(trialDays()).toBe(14);
    vi.stubEnv("BILLING_TRIAL_DAYS", "30");
    expect(trialDays()).toBe(30);
    vi.stubEnv("BILLING_TRIAL_DAYS", "not-a-number");
    expect(trialDays()).toBe(14);
  });

  it("parses the founding cutoff date, null when unset or invalid", () => {
    expect(foundingCutoff()).toBeNull();
    vi.stubEnv("BILLING_FOUNDING_CUTOFF", "2026-07-28");
    expect(foundingCutoff()?.getUTCFullYear()).toBe(2026);
    vi.stubEnv("BILLING_FOUNDING_CUTOFF", "garbage");
    expect(foundingCutoff()).toBeNull();
  });
});
