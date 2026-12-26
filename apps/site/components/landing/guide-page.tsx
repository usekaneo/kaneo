import { formatDate } from "@/lib/format-date";
import { SitePage } from "@/components/landing/site-page";
import { GuideTable } from "@/components/landing/guide-table";
import {
  breadcrumbJsonLd,
  faqJsonLd,
  JsonLd,
} from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { BlogCta } from "@/components/landing/blog-cta";
import { LinkTags } from "@/components/landing/link-tags";
import { PageSection } from "@/components/landing/page-section";
import { TextLink } from "@/components/landing/text-link";
import type { Guide } from "@/lib/guides";
import { guidePath } from "@/lib/guides";

export function GuidePage({ data }: { data: Guide }) {
  const path = guidePath(data.slug);

  return (
    <SitePage>
      <JsonLd data={faqJsonLd(data.faq)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Guides", path: "/guides" },
          { name: data.question, path },
        ])}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: data.title,
          description: data.description,
          dateModified: data.updatedOn,
          inLanguage: "en",
          mainEntityOfPage: `https://kaneo.app${path}`,
          author: { "@type": "Organization", name: "Kaneo" },
          publisher: { "@type": "Organization", name: "Kaneo" },
        }}
      />
      <div className="mx-auto w-[min(100%-2.5rem,48rem)] pt-12 pb-16 md:pt-20 md:pb-24">
        <PageIntro
          eyebrow={
            <a className="hover:underline" href="/guides">
              Guides
            </a>
          }
          title={data.question}
        />
        <div className="mt-10 rounded-2xl bg-brand p-6 text-ink sm:p-8">
          <h2 className="font-semibold">Short answer</h2>
          <p className="mt-2.5 text-lg leading-relaxed">{data.answer}</p>
        </div>
        <p className="mt-4 text-muted-foreground text-sm">
          Last updated {formatDate(data.updatedOn)}. Written by the Kaneo team,
          who also build one of the tools mentioned.
        </p>

        <div className="mt-16 space-y-16">
          {data.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="display display-md">{section.heading}</h2>
              {section.body?.map((paragraph) => (
                <p
                  className="mt-4 text-[1.0625rem] text-foreground/80 leading-[1.75]"
                  key={paragraph.slice(0, 40)}
                >
                  {paragraph}
                </p>
              ))}
              {section.table ? <GuideTable data={section.table} /> : null}
              {section.items ? (
                <div className="mt-6 border-foreground border-t-2">
                  {section.items.map((item) => (
                    <div className="border-b py-5" key={item.name}>
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <h3 className="font-semibold text-lg">
                          {item.href ? (
                            <TextLink href={item.href}>{item.name}</TextLink>
                          ) : (
                            item.name
                          )}
                        </h3>
                        {item.meta ? (
                          <span className="text-muted-foreground text-sm">
                            {item.meta}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 text-muted-foreground leading-relaxed">
                        {item.body}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ))}
        </div>

        <h2 className="display display-md mt-20">Frequently asked</h2>
        <div className="mt-6 border-foreground border-t-2">
          {data.faq.map((entry) => (
            <div className="border-b py-6" key={entry.question}>
              <h3 className="font-semibold text-lg">{entry.question}</h3>
              <p className="mt-2 text-muted-foreground leading-relaxed">
                {entry.answer}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-16">
          <BlogCta />
        </div>
      </div>

      <PageSection title="Keep reading" tone="fog">
        <LinkTags links={data.related} />
      </PageSection>
    </SitePage>
  );
}
