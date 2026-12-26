import { formatDate } from "@/lib/format-date";
import { SitePage } from "@/components/landing/site-page";
import { Check, Minus } from "lucide-react";
import {
  breadcrumbJsonLd,
  faqJsonLd,
  JsonLd,
} from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { Action } from "@/components/brand/action";
import { LinkTags } from "@/components/landing/link-tags";
import { PageSection } from "@/components/landing/page-section";
import { TextLink } from "@/components/landing/text-link";
import { cloudSignUp } from "@/lib/site-links";
import { alternativePath, comparisons } from "@/lib/comparisons";
import type { Cell, Comparison } from "@/lib/comparisons/types";
import { landing } from "@/lib/landing";

export type { Comparison };

function CellValue({ value, emphasize }: { value: Cell; emphasize?: boolean }) {
  if (typeof value === "boolean") {
    return (
      <span className="inline-flex items-center justify-center">
        {value ? (
          <Check
            strokeWidth={2.5}
            aria-hidden="true"
            className={emphasize ? "size-5" : "size-5 text-foreground/45"}
          />
        ) : (
          <Minus aria-hidden="true" className="size-5 text-foreground/35" />
        )}
        <span className="sr-only">
          {value ? landing.comparison.yes : landing.comparison.no}
        </span>
      </span>
    );
  }
  return (
    <span className={emphasize ? "font-medium" : "text-muted-foreground"}>
      {value}
    </span>
  );
}

export function ComparisonPage({ data }: { data: Comparison }) {
  const path = alternativePath(data.slug);
  const related = data.related
    .map((slug) => comparisons[slug])
    .filter((entry): entry is Comparison => Boolean(entry));

  const facts = [
    { label: "License", value: data.facts.license },
    { label: "Hosting", value: data.facts.hosting },
    { label: "Single sign-on", value: data.facts.sso },
    { label: "Pricing", value: data.facts.pricing },
  ];

  return (
    <SitePage
      header={
        <PageIntro
          description={data.subheading}
          eyebrow={
            <a className="hover:underline" href="/alternatives">
              Comparisons
            </a>
          }
          title={data.heading}
        >
          <div className="mt-9 flex flex-wrap gap-3">
            <Action href={cloudSignUp} tone="ink">
              Start 14-day free trial
            </Action>
            <Action href="/pricing" tone="outline">
              See pricing
            </Action>
          </div>
        </PageIntro>
      }
    >
      <JsonLd data={faqJsonLd(data.faq)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Alternatives", path: "/alternatives" },
          { name: `Kaneo vs ${data.competitor}`, path },
        ])}
      />
      <PageSection>
        <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr] lg:gap-20">
          <div>
            <h2 className="font-semibold text-muted-foreground">
              Short answer: is Kaneo a good {data.competitor} alternative?
            </h2>
            <p className="display mt-4 text-pretty text-[clamp(1.25rem,1.9vw,1.625rem)] leading-[1.35] tracking-[-0.02em] [font-weight:600]">
              {data.verdict}
            </p>
          </div>
          <dl className="self-start border-foreground border-t-2">
            {facts.map((fact) => (
              <div
                className="grid grid-cols-[8rem_1fr] gap-4 border-b py-4 leading-relaxed"
                key={fact.label}
              >
                <dt className="font-semibold">{fact.label}</dt>
                <dd className="text-muted-foreground">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative mt-16 overflow-x-auto md:mt-20">
          <table className="w-full min-w-[36rem] table-fixed border-separate border-spacing-0">
            <caption className="sr-only">{data.heading}</caption>
            <thead>
              <tr>
                <th
                  className="w-[40%] border-foreground border-b-2 py-4 pr-4 text-left font-semibold"
                  scope="col"
                >
                  {landing.comparison.feature}
                </th>
                <th
                  className="display display-sm rounded-t-2xl bg-brand px-4 py-4 text-center text-ink"
                  scope="col"
                >
                  Kaneo
                </th>
                <th
                  className="display display-sm border-foreground border-b-2 px-4 py-4 text-center"
                  scope="col"
                >
                  {data.competitor}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr className="group" key={row.feature}>
                  <th
                    className="border-b py-4 pr-4 text-left font-normal"
                    scope="row"
                  >
                    {row.feature}
                  </th>
                  <td className="border-ink/10 border-b bg-brand px-4 py-4 text-center text-ink group-last:rounded-b-2xl group-last:border-b-0">
                    <CellValue emphasize value={row.kaneo} />
                  </td>
                  <td className="border-b px-4 py-4 text-center">
                    <CellValue value={row.them} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-5 text-muted-foreground text-sm leading-relaxed">
          {data.competitor} details checked on {formatDate(data.verifiedOn)}.{" "}
          {data.sources.map((source, index) => (
            <span key={source.href}>
              {index > 0 ? ", " : ""}
              <a
                className="underline underline-offset-4 hover:text-foreground"
                href={source.href}
              >
                {source.label}
              </a>
            </span>
          ))}
          .
        </p>
      </PageSection>

      <PageSection title="Why teams choose Kaneo" tone="fog">
        <div className="grid gap-10 md:grid-cols-3">
          {data.reasons.map((reason) => (
            <div key={reason.title}>
              <h3 className="display display-sm">{reason.title}</h3>
              <p className="mt-2.5 text-muted-foreground leading-relaxed">
                {reason.body}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-14 grid gap-4 lg:grid-cols-2">
          <div className="rounded-3xl bg-ink-panel p-7 text-white sm:p-10 lg:last:col-span-2">
            <h3 className="display display-sm">
              When {data.competitor} is the better choice
            </h3>
            <p className="mt-3 text-white/75 leading-relaxed">
              {data.honestNote}
            </p>
          </div>
          {data.migration ? (
            <div className="rounded-3xl bg-background p-7 sm:p-10">
              <h3 className="display display-sm">Moving over</h3>
              <p className="mt-3 text-muted-foreground leading-relaxed">
                {data.migration.body}{" "}
                <TextLink
                  className="text-foreground"
                  href={data.migration.href}
                >
                  {data.migration.linkText}
                </TextLink>
                .
              </p>
            </div>
          ) : null}
        </div>
      </PageSection>

      <PageSection title={`Kaneo vs ${data.competitor}, answered`}>
        <div className="grid gap-x-16 gap-y-10 md:grid-cols-2">
          {data.faq.map((entry) => (
            <div key={entry.question}>
              <h3 className="display display-sm">{entry.question}</h3>
              <p className="mt-2.5 text-muted-foreground leading-relaxed">
                {entry.answer}
              </p>
            </div>
          ))}
        </div>
        {related.length > 0 ? (
          <div className="mt-16">
            <h3 className="mb-4 font-semibold">Other comparisons</h3>
            <LinkTags
              links={[
                ...related.map((entry) => ({
                  href: alternativePath(entry.slug),
                  label: `Kaneo vs ${entry.competitor}`,
                })),
                ...(data.guides ?? []),
                { href: "/alternatives", label: "All alternatives" },
              ]}
            />
          </div>
        ) : null}
      </PageSection>
    </SitePage>
  );
}
