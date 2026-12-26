import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { BlogPostCard } from "@/components/landing/blog-post-card";
import { ContentCard } from "@/components/landing/content-card";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { LinkTags } from "@/components/landing/link-tags";
import { PageSection } from "@/components/landing/page-section";
import { getPosts } from "@/lib/blog";
import { formatDate } from "@/lib/format-date";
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
    <SitePage
      header={
        <PageIntro
          description="Price, license, hosting and features for each tool. We also say when the other tool is the better choice."
          title="How Kaneo compares"
        />
      }
    >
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
      {groups.map((group, index) => (
        <PageSection
          description={group.body}
          id={group.id}
          key={group.id}
          title={group.title}
          tone={index % 2 ? "fog" : "plain"}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {comparisonList
              .filter((comparison) => comparison.category === group.id)
              .map((comparison) => (
                <ContentCard
                  body={comparison.summary}
                  footer={
                    <time
                      className="opacity-60"
                      dateTime={comparison.verifiedOn}
                    >
                      Checked {formatDate(comparison.verifiedOn, "short")}
                    </time>
                  }
                  href={alternativePath(comparison.slug)}
                  key={comparison.slug}
                  title={`Kaneo vs ${comparison.competitor}`}
                />
              ))}
          </div>
        </PageSection>
      ))}

      <PageSection
        link={{ href: "/guides", label: "All guides" }}
        title="Guides worth reading first"
      >
        <LinkTags
          links={guideList.slice(0, 8).map((guide) => ({
            href: guidePath(guide.slug),
            label: guide.question,
          }))}
        />
      </PageSection>

      {posts.length > 0 ? (
        <PageSection
          link={{ href: "/blog", label: "All posts" }}
          title="Round-ups from the blog"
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
