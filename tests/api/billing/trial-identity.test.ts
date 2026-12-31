import { describe, expect, it } from "vite-plus/test";
import {
  hashTrialEmail,
  normalizeTrialEmail,
} from "../../../apps/api/src/billing/trial-identity";

describe("normalizeTrialEmail", () => {
  it("keeps the address when stripping would empty the local part", () => {
    expect(normalizeTrialEmail("+tag@kaneo.app")).toBe("+tag@kaneo.app");
  });
});

describe("hashTrialEmail", () => {
  it("hashes case, whitespace and plus variants without retaining the address", () => {
    const hash = hashTrialEmail("  Andrej+one@Kaneo.APP ");
    expect(hash).toBe(hashTrialEmail("andrej@kaneo.app"));
    expect(hash).not.toContain("kaneo");
  });

  it("differs for different mailboxes", () => {
    expect(hashTrialEmail("a@kaneo.app")).not.toBe(
      hashTrialEmail("b@kaneo.app"),
    );
  });
});
