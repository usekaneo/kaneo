const APP_URL = "https://cloud.kaneo.app";

const MANAGED_CONTACT =
  "mailto:support@kaneo.app?subject=Managed%20Kaneo%20instance&body=Team%20size%3A%0AIdentity%20provider%3A%0AAnything%20else%20we%20should%20know%3A";

const MANAGED_PRICE = {
  price: 299,
  suffix: "/ month",
  note: "Starting price, flat for the whole instance",
};

export type Interval = "monthly" | "annual";

export type Plan = {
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

export const plans: Plan[] = [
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

/** The checkout plan and interval travel with the sign-up link. */
export function planHref(plan: Plan, interval: Interval) {
  return plan.checkout
    ? `${APP_URL}/auth/sign-up?checkout=${plan.checkout}-${interval}`
    : plan.cta.href;
}
