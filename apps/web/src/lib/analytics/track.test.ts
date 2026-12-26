import { afterEach, describe, expect, it } from "vite-plus/test";
import { isTrackingEnabled, track } from "./track";

afterEach(() => {
  delete window.plausible;
});

describe("track", () => {
  it("does nothing when Plausible is not loaded, as on self-hosted instances", () => {
    expect(isTrackingEnabled()).toBe(false);
    expect(() => track("Signup")).not.toThrow();
  });

  it("never lets an analytics failure reach the caller", () => {
    window.plausible = () => {
      throw new Error("blocked");
    };

    expect(() => track("Invite Sent")).not.toThrow();
  });
});
