import { landing } from "@/lib/landing";
import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { BlogPostCard } from "@/components/landing/blog-post-card";
import { ContentCard } from "@/components/landing/content-card";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { SectionSeparator } from "@/components/landing/section-separator";
import { getPosts } from "@/lib/blog";
import { guidePath } from "@/lib/guides";
import { guideGroups } from "@/lib/guides/groups";
import { withSocialMetadata } from "@/lib/metadata";

export const metadata: Metadata = withSocialMetadata({
  title: "Guides",
  description:
    "Practical guides to project management: choosing a tool, planning and scheduling a project, agile and kanban basics, and self-hosting your own tracker.",
  alternates: { canonical: "/guides" },
});

export default function Page() {
  const posts = getPosts().slice(0, 3);

  return (
    <SitePage>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Guides", path: "/guides" },
        ])}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "Kaneo guides",
          itemListElement: guideGroups
            .flatMap((group) => group.guides)
            .map((guide, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: guide.question,
              url: `https://kaneo.app${guidePath(guide.slug)}`,
            })),
        }}
      />
      <section className="px-6 py-12 md:py-20">
        <div className="mx-auto w-full max-w-[1200px]">
          <PageIntro
            title={landing.interior.guidesTitle}
            description={landing.interior.guidesLead}
          />

          <div className="mt-10 grid items-start gap-10 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-12">
            <nav
              aria-label={landing.interior.guidesNavigation}
              className="flex flex-col rounded-[20px] border bg-sidebar px-5 py-3 lg:sticky lg:top-6"
            >
              {guideGroups.map((group) => (
                <a
                  key={group.id}
                  href={`#${group.id}`}
                  className="flex min-h-11 items-center rounded-sm px-1 text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {group.title}
                </a>
              ))}
            </nav>
            <div className="space-y-12">
              {guideGroups.map((group) => (
                <section aria-labelledby={group.id} key={group.id}>
                  <h2
                    className="scroll-mt-8 text-2xl font-semibold md:text-3xl"
                    id={group.id}
                  >
                    {group.title}
                  </h2>
                  <div className="mt-4 grid gap-x-8 sm:grid-cols-2">
                    {group.guides.map((guide) => (
                      <ContentCard
                        body={guide.summary}
                        href={guidePath(guide.slug)}
                        key={guide.slug}
                        title={guide.question}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      </section>

      {posts.length > 0 ? (
        <SectionSeparator>
          <section className="px-6 py-12 md:py-16">
            <div className="mx-auto w-full max-w-[1200px]">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <h2 className="font-medium text-2xl md:text-3xl">
                  Latest from the blog
                </h2>
                <a
                  className="text-muted-foreground text-sm transition-colors hover:text-foreground"
                  href="/blog"
                >
                  All posts
                </a>
              </div>
              <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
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
