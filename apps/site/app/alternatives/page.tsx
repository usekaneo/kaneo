import { landing } from "@/lib/landing";
import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { BlogPostCard } from "@/components/landing/blog-post-card";
import { ContentCard } from "@/components/landing/content-card";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { SectionSeparator } from "@/components/landing/section-separator";
import { getPosts } from "@/lib/blog";
import { formatBlogDateShort } from "@/lib/blog/format";
import { alternativePath, comparisonList } from "@/lib/comparisons";
import { guideList, guidePath } from "@/lib/guides";
import { withSocialMetadata } from "@/lib/metadata";

export const metadata: Metadata = withSocialMetadata({
  title: "Kaneo alternatives and comparisons",
  description:
    "How Kaneo compares to Jira, Trello, Asana, ClickUp, monday.com, Plane, OpenProject, Redmine, and other project management tools, with Kaneo Cloud from $4 a month.",
  alternates: { canonical: "/alternatives" },
});

const groups = [
  {
    id: "saas",
    title: "Hosted, closed-source tools",
    body: "None of these can be run on your own infrastructure. The comparison is mostly about pricing, data ownership, and how much tool you have to administer.",
  },
  {
    id: "open-source",
    title: "Open-source and self-hosted tools",
    body: "These are peers. The differences are licence, how much you have to run, and which features sit behind a paid edition.",
  },
] as const;

export default function Page() {
  const posts = getPosts().slice(0, 3);

  return (
    <SitePage>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Alternatives", path: "/alternatives" },
        ])}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "Kaneo comparisons",
          itemListElement: comparisonList.map((comparison, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: `Kaneo vs ${comparison.competitor}`,
            url: `https://kaneo.app${alternativePath(comparison.slug)}`,
          })),
        }}
      />
      <section className="px-6 pt-12 pb-8 md:pt-20 md:pb-10 ">
        <div className="mx-auto w-full max-w-[1200px]">
          <PageIntro
            title={landing.interior.comparisonsTitle}
            description={landing.interior.comparisonsLead}
          />
          <nav
            aria-label={landing.interior.comparisonsNavigation}
            className="mt-6 flex flex-wrap gap-x-6 gap-y-2"
          >
            {groups.map((group) => (
              <a
                key={group.id}
                href={`#${group.id}`}
                className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
              >
                {group.title}
              </a>
            ))}
          </nav>
        </div>
      </section>

      {groups.map((group) => (
        <SectionSeparator key={group.id}>
          <section className="px-6 py-9 md:py-12">
            <div className="mx-auto w-full max-w-[1200px]">
              <div className="max-w-2xl">
                <h2
                  id={group.id}
                  className="scroll-mt-8 text-2xl font-semibold md:text-3xl"
                >
                  {group.title}
                </h2>
                <p className="mt-3 text-muted-foreground leading-relaxed">
                  {group.body}
                </p>
              </div>
              <div className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
                {comparisonList
                  .filter((comparison) => comparison.category === group.id)
                  .map((comparison) => (
                    <ContentCard
                      body={comparison.summary}
                      href={alternativePath(comparison.slug)}
                      key={comparison.slug}
                      meta={[
                        <time dateTime={comparison.verifiedOn} key="checked">
                          Checked {formatBlogDateShort(comparison.verifiedOn)}
                        </time>,
                      ]}
                      title={`Kaneo vs ${comparison.competitor}`}
                    />
                  ))}
              </div>
            </div>
          </section>
        </SectionSeparator>
      ))}

      <SectionSeparator>
        <section className="px-6 py-12 md:py-16">
          <div className="mx-auto w-full max-w-[1200px]">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <h2 className="font-medium text-2xl md:text-3xl">
                Guides worth reading first
              </h2>
              <a
                className="text-muted-foreground text-sm transition-colors hover:text-foreground"
                href="/guides"
              >
                All guides
              </a>
            </div>
            <div className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
              {guideList.slice(0, 3).map((guide) => (
                <ContentCard
                  body={guide.summary}
                  href={guidePath(guide.slug)}
                  key={guide.slug}
                  meta={[
                    "Guide",
                    <time dateTime={guide.updatedOn} key="updated">
                      Updated {formatBlogDateShort(guide.updatedOn)}
                    </time>,
                  ]}
                  title={guide.question}
                />
              ))}
            </div>
          </div>
        </section>
      </SectionSeparator>

      {posts.length > 0 ? (
        <SectionSeparator>
          <section className="px-6 py-12 md:py-16">
            <div className="mx-auto w-full max-w-[1200px]">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <h2 className="font-medium text-2xl md:text-3xl">
                  Round-ups from the blog
                </h2>
                <a
                  className="text-muted-foreground text-sm transition-colors hover:text-foreground"
                  href="/blog"
                >
                  All posts
                </a>
              </div>
              <div className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
                {posts.map((post) => (
                  <BlogPostCard key={post.slug} post={post} />
                ))}
              </div>
            </div>
          </section>
        </SectionSeparator>
      ) : null}
    </SitePage>
  );
}
