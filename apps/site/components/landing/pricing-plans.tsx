"use client";

import NumberFlow from "@number-flow/react";
import { ArrowRight, Check } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";

const APP_URL = "https://cloud.kaneo.app";

const MANAGED_CONTACT =
  "mailto:support@kaneo.app?subject=Managed%20Kaneo%20instance&body=Team%20size%3A%0AIdentity%20provider%3A%0AAnything%20else%20we%20should%20know%3A";

const MANAGED_PRICE = {
  price: 299,
  suffix: "/ month",
  note: "Starting price, flat for the whole instance",
};

type Interval = "monthly" | "annual";

type Plan = {
  id?: string;
  name: string;
  tagline: string;
  checkout?: "personal" | "team";
  monthly: { price: number; suffix: string; note: string };
  annual: { price: number; suffix: string; note: string };
  features: string[];
  cta: { href: string; label: string; event?: string };
  highlighted?: boolean;
};

const plans: Plan[] = [
  {
    name: "Cloud Personal",
    tagline: "Managed hosting for one",
    checkout: "personal",
    monthly: { price: 4, suffix: "/ month", note: "Billed monthly" },
    annual: {
      price: 40,
      suffix: "/ year",
      note: "$3.33 / month, billed yearly",
    },
    features: [
      "Single user",
      "Unlimited projects and tasks",
      "Automatic backups and updates",
      "Email support",
    ],
    cta: { href: APP_URL, label: "Start 14-day free trial" },
  },
  {
    name: "Cloud Team",
    tagline: "Managed hosting for teams",
    checkout: "team",
    monthly: { price: 5, suffix: "/ user / month", note: "Billed monthly" },
    annual: {
      price: 50,
      suffix: "/ user / year",
      note: "$4.17 / user / month, billed yearly",
    },
    features: [
      "Unlimited team members",
      "Unlimited projects and tasks",
      "Workspace roles and permissions",
      "Automatic backups and updates",
      "Priority email support",
    ],
    cta: { href: APP_URL, label: "Start 14-day free trial" },
    highlighted: true,
  },
  {
    id: "managed-instance",
    name: "Managed instance",
    tagline: "Your own Kaneo, run by us",
    monthly: MANAGED_PRICE,
    annual: MANAGED_PRICE,
    features: [
      "A dedicated instance with its own database",
      "Your own domain and single sign-on",
      "Daily backups and regular restore tests",
      "Upgrades and security fixes applied for you",
      "Hosted in the EU",
      "A direct line to the maintainers",
    ],
    cta: {
      href: MANAGED_CONTACT,
      label: "Talk to us",
      event: "Managed+Instance+Inquiry",
    },
  },
];

export function PricingPlans({ intro }: { intro: ReactNode }) {
  const [interval, setInterval] = useState<Interval>("annual");

  return (
    <div>
      <div className="flex flex-col items-start gap-6 md:flex-row md:items-end md:justify-between">
        {intro}
        <div className="flex shrink-0 rounded-full border bg-sidebar p-1 text-sm">
          {(["monthly", "annual"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setInterval(value)}
              aria-pressed={interval === value}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full px-3 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 sm:px-4 ${
                interval === value
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className="capitalize">{value}</span>
              {value === "annual" && (
                <span className="whitespace-nowrap rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                  2 months free
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-9 grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
        {plans.map((plan) => {
          const price = interval === "monthly" ? plan.monthly : plan.annual;
          const href = plan.checkout
            ? `${APP_URL}/auth/sign-up?checkout=${plan.checkout}-${interval}`
            : plan.cta.href;
          return (
            <article
              key={plan.name}
              id={plan.id}
              className={`flex min-w-0 scroll-mt-24 flex-col rounded-[22px] p-6 sm:p-8 ${
                plan.highlighted
                  ? "bg-brand-navy text-white [--foreground:#fff] [--muted-foreground:#cfdbf4] [--primary:#fff] [--primary-foreground:var(--brand-navy)]"
                  : "border bg-card"
              }`}
            >
              <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-xl">{plan.name}</h2>
                {plan.highlighted ? (
                  <span className="rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-white">
                    Most popular
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-muted-foreground text-sm">
                {plan.tagline}
              </p>

              <div className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <NumberFlow
                  value={price.price}
                  locales="en-US"
                  format={{
                    style: "currency",
                    currency: "USD",
                    maximumFractionDigits: 0,
                  }}
                  transformTiming={{
                    duration: 250,
                    easing: "cubic-bezier(0.23, 1, 0.32, 1)",
                  }}
                  opacityTiming={{
                    duration: 150,
                    easing: "cubic-bezier(0.23, 1, 0.32, 1)",
                  }}
                  respectMotionPreference
                  className="text-5xl font-semibold tracking-tight tabular-nums"
                />
                <span className="text-muted-foreground text-sm">
                  {price.suffix}
                </span>
              </div>
              <p className="mt-1.5 text-muted-foreground text-sm">
                {price.note}
              </p>

              <Button
                variant={plan.highlighted ? "default" : "outline"}
                size="lg"
                className={`mt-6 h-12 w-full gap-3 rounded-full px-4 text-sm sm:h-12 ${
                  plan.cta.event ? `plausible-event-name=${plan.cta.event}` : ""
                }`}
                render={<a href={href} />}
              >
                {plan.cta.label}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>

              <ul className="mt-6 flex-1 space-y-3 border-t border-current/15 pt-6 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <Check
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                    />
                    <span className="text-foreground/90">{feature}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
    </div>
  );
}
