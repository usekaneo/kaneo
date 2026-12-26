import { describe, expect, it } from "vite-plus/test";
import { getOnboardingSteps, getStepProgress } from "./onboarding-steps";

describe("onboarding steps", () => {
  it("offers team invitations before the plan", () => {
    const steps = getOnboardingSteps({
      usage: "team",
      canInvite: true,
      offersPlan: true,
    });
    expect(steps).toEqual(["workspace", "usage", "project", "invite", "plan"]);
  });

  it("counts every step except the ready screen", () => {
    const steps = getOnboardingSteps({
      usage: "team",
      canInvite: true,
      offersPlan: false,
    });
    expect(getStepProgress(steps, "project")).toEqual({ current: 3, total: 4 });
    expect(getStepProgress(steps, "invite")).toEqual({ current: 4, total: 4 });
  });
});
