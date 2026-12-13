import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { PageIntro } from "@/components/landing/page-intro";
import { PricingPlans } from "@/components/landing/pricing-plans";
import { SectionSeparator } from "@/components/landing/section-separator";
import { withSocialMetadata } from "@/lib/metadata";
import { landing } from "@/lib/landing";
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
    <SitePage>
      <section className="px-6 pt-12 pb-10 md:pt-20 md:pb-16">
        <div className="mx-auto max-w-[1200px]">
          <PricingPlans
            intro={
              <PageIntro
                title={landing.interior.pricingTitle}
                description={landing.interior.pricingLead}
              />
            }
          />

          <div className="mt-5 grid gap-6 rounded-[22px] border bg-sidebar p-6 md:grid-cols-[1fr_auto] md:items-center md:p-8">
            <div>
              <h2 className="text-xl font-semibold">
                {landing.homepage.selfHost}
              </h2>
              <p className="mt-2 max-w-xl text-base leading-relaxed text-muted-foreground">
                {landing.homepage.hosting.description}
              </p>
            </div>
            <a
              className="w-fit rounded-full border bg-background px-5 py-3 text-sm font-semibold hover:border-primary/30 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              href={installationGuide}
            >
              {landing.homepage.hosting.guide}
            </a>
          </div>
        </div>
      </section>

      <SectionSeparator>
        <section className="px-6 py-12 md:py-16">
          <div className="mx-auto grid w-full max-w-[1200px] gap-8 md:grid-cols-2 lg:grid-cols-4">
            {notes.map((note) => (
              <div key={note.title} className="space-y-2">
                <h3 className="font-medium text-sm">{note.title}</h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {note.body}
                  {note.email && (
                    <>
                      {" "}
                      <a
                        className="text-foreground underline underline-offset-4 hover:no-underline"
                        href={`mailto:${note.email}`}
                      >
                        {note.email}
                      </a>
                      .
                    </>
                  )}
                  {note.link && (
                    <>
                      {" "}
                      <a
                        className="text-foreground underline underline-offset-4 hover:no-underline"
                        href={note.link.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {note.link.label}
                      </a>
                    </>
                  )}
                </p>
              </div>
            ))}
          </div>
        </section>
      </SectionSeparator>
    </SitePage>
  );
}
