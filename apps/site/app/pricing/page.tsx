import { Action } from "@/components/brand/action";
import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { PageIntro } from "@/components/landing/page-intro";
import { PricingPlans } from "@/components/landing/pricing-plans";
import { PageSection } from "@/components/landing/page-section";
import { TextLink } from "@/components/landing/text-link";
import { withSocialMetadata } from "@/lib/metadata";
import { appStoreUrl } from "@/lib/product";
import { installationGuide } from "@/lib/site-links";

export const metadata: Metadata = withSocialMetadata({
  title: "Pricing",
  description:
    "Kaneo Cloud from $4 a month, with no feature tiers. Start a 14-day free trial, no credit card required.",
  alternates: {
    canonical: "/pricing",
  },
});

const notes = [
  {
    title: "Already on Kaneo Cloud?",
    body: "Accounts created before paid plans launched keep free access for at least 12 months, with 6 months notice before anything changes, and a full export or self-hosting path either way.",
  },
  {
    title: "Fair billing",
    body: "Payments are processed by Creem as merchant of record; applicable taxes are handled where required. Cancel anytime; your plan stays active until the end of the billing period.",
  },
  {
    title: "Mobile apps",
    body: "The iPhone and iPad app is free for Kaneo Cloud accounts. Using it with a self-hosted server is a one-time $9.99 unlock per person.",
    link: { label: "Get it on the App Store", href: appStoreUrl },
  },
  {
    title: "Questions?",
    body: "We answer billing and pricing questions at",
    email: "support@kaneo.app",
  },
];

export default function PricingPage() {
  return (
    <SitePage
      headerMark={false}
      header={
        <div className="pb-52">
          <PageIntro
            description="Every plan includes every feature. The trial lasts 14 days and needs no credit card."
            title="Kaneo Cloud pricing"
          />
        </div>
      }
    >
      {/* The plans start on the brand-coloured band and run over its edge. */}
      <section className="wrap -mt-60 relative pb-16 md:-mt-64 md:pb-24">
        <PricingPlans />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-10 gap-y-6 rounded-3xl bg-fog p-7 sm:p-10">
          <div className="max-w-2xl">
            <h2 className="display display-md">Or host it yourself for $0</h2>
            <p className="mt-3 text-lg text-muted-foreground leading-relaxed">
              Kaneo is MIT licensed. Run it with Docker Compose or Helm, with
              single sign-on included and as many people as you like.
            </p>
          </div>
          <Action href={installationGuide}>Read the install guide</Action>
        </div>
      </section>

      <PageSection className="grid gap-x-16 gap-y-10 md:grid-cols-2" tone="fog">
        {notes.map((note) => (
          <div key={note.title}>
            <h2 className="display display-sm">{note.title}</h2>
            <p className="mt-2.5 text-muted-foreground leading-relaxed">
              {note.body}
              {note.email ? (
                <>
                  {" "}
                  <TextLink
                    className="text-foreground"
                    href={`mailto:${note.email}`}
                  >
                    {note.email}
                  </TextLink>
                  .
                </>
              ) : null}
              {note.link ? (
                <>
                  {" "}
                  <TextLink
                    className="text-foreground"
                    href={note.link.href}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {note.link.label}
                  </TextLink>
                </>
              ) : null}
            </p>
          </div>
        ))}
      </PageSection>
    </SitePage>
  );
}
