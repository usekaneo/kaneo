import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import type { GetBillingResponse } from "@/fetchers/billing/get-billing";
import { CurrentPlanCard } from "./current-plan-card";

const m = vi.hoisted(() => ({ portal: vi.fn() }));

vi.mock("@/lib/i18n", () => ({
  i18n: { t: (key: string) => key, language: "en-US" },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/mutations/billing/use-billing-actions", () => ({
  useOpenBillingPortal: () => ({ mutate: m.portal, isPending: false }),
}));

const DAY_MS = 24 * 60 * 60 * 1000;

function billing(overrides: Partial<GetBillingResponse>) {
  return {
    billingEnabled: true,
    foundingFree: false,
    plan: null,
    status: null,
    billingInterval: null,
    seats: 1,
    currentPeriodEnd: null,
    canceledAt: null,
    hasCustomer: false,
    trialEndsAt: null,
    ...overrides,
  } as GetBillingResponse;
}

describe("CurrentPlanCard", () => {
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());

  it("limits the subscription portal to billing managers", () => {
    const props = {
      billing: billing({ plan: "team", status: "past_due", hasCustomer: true }),
      workspaceId: "w1",
      onChoosePlan: () => {},
    };
    const { rerender } = render(
      <CurrentPlanCard {...props} canManage={false} />,
    );
    const manage = () =>
      screen.getByRole("button", { name: "settings:billing.manage" });
    expect(manage()).toBeDisabled();

    rerender(<CurrentPlanCard {...props} canManage />);
    expect(screen.getByText("settings:billing.status.past_due")).toBeVisible();
    fireEvent.click(manage());
    expect(m.portal).toHaveBeenCalledOnce();
  });

  it("shows days left on an active trial and jumps to the plans", () => {
    const onChoosePlan = vi.fn();
    render(
      <CurrentPlanCard
        billing={billing({
          trialEndsAt: new Date(Date.now() + 9 * DAY_MS).toISOString(),
        })}
        workspaceId="w1"
        canManage
        onChoosePlan={onChoosePlan}
      />,
    );

    expect(
      screen.getByText("settings:billing.trial.badgeDaysLeft"),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", {
        name: "settings:billing.trialCard.choosePlan",
      }),
    );
    expect(onChoosePlan).toHaveBeenCalled();
  });

  it("flags an expired trial", () => {
    render(
      <CurrentPlanCard
        billing={billing({
          trialEndsAt: new Date(Date.now() - DAY_MS).toISOString(),
        })}
        workspaceId="w1"
        canManage
        onChoosePlan={() => {}}
      />,
    );

    expect(
      screen.getByText("settings:billing.trial.expiredTitle"),
    ).toBeTruthy();
  });

  it("shows the founding free plan without a plan action", () => {
    render(
      <CurrentPlanCard
        billing={billing({ foundingFree: true })}
        workspaceId="w1"
        canManage
        onChoosePlan={() => {}}
      />,
    );

    expect(
      screen.getByText("settings:billing.foundingFree.title"),
    ).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
