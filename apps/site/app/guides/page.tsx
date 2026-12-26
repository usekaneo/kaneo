import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { BlogPostCard } from "@/components/landing/blog-post-card";
import { ContentCard } from "@/components/landing/content-card";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { PageSection } from "@/components/landing/page-section";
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
    <SitePage
      header={
        <PageIntro
          description="How to pick a tool, plan a project, set up a workflow or host your own tracker. Each guide starts with a short answer."
          title="Project management guides"
        />
      }
    >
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
      <PageSection className="grid items-start gap-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-16">
        <nav
          aria-label="Guide topics"
          className="flex flex-wrap gap-x-5 lg:sticky lg:top-8 lg:flex-col"
        >
          {guideGroups.map((group) => (
            <a
              className="flex min-h-11 items-center rounded-sm font-semibold decoration-2 decoration-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              href={`#${group.id}`}
              key={group.id}
            >
              {group.title}
            </a>
          ))}
        </nav>
        <div className="space-y-16 md:space-y-20">
          {guideGroups.map((group) => (
            <section aria-labelledby={group.id} key={group.id}>
              <h2
                className="display scroll-mt-10 text-[clamp(1.75rem,3.2vw,2.75rem)]"
                id={group.id}
              >
                {group.title}
              </h2>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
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
      </PageSection>

      {posts.length > 0 ? (
        <PageSection
          link={{ href: "/blog", label: "All posts" }}
          title="Latest from the blog"
          tone="fog"
        >
          <div className="grid gap-3 md:grid-cols-3">
            {posts.map((post) => (
              <BlogPostCard key={post.slug} post={post} />
            ))}
          </div>
        </PageSection>
      ) : null}
    </SitePage>
  );
}
