import { landing } from "@/lib/landing";
import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { BlogIndex } from "@/components/landing/blog-index";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import {
  blogPath,
  getFeaturedPost,
  getPosts,
  getUsedCategories,
} from "@/lib/blog";
import { withSocialMetadata } from "@/lib/metadata";

export const metadata: Metadata = withSocialMetadata({
  title: "Blog",
  description:
    "Round-ups, comparisons, and honest writing from the Kaneo team on choosing, self-hosting, and paying for project management software.",
  alternates: {
    canonical: "/blog",
    types: { "application/rss+xml": "https://kaneo.app/blog/rss.xml" },
  },
});

export default function Page() {
  const posts = getPosts();
  const featured = getFeaturedPost();
  const rest = posts.filter((post) => post.slug !== featured?.slug);

  return (
    <SitePage>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Blog", path: "/blog" },
        ])}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Blog",
          name: "Kaneo blog",
          url: "https://kaneo.app/blog",
          inLanguage: "en",
          publisher: { "@type": "Organization", name: "Kaneo" },
          blogPost: posts.map((post) => ({
            "@type": "BlogPosting",
            headline: post.title,
            description: post.excerpt,
            datePublished: post.date,
            url: `https://kaneo.app${blogPath(post.slug)}`,
            author: { "@type": "Person", name: post.author.name },
          })),
        }}
      />
      <BlogIndex
        categories={getUsedCategories()}
        description={landing.interior.blogLead}
        eyebrow="Blog"
        featured={featured}
        posts={rest}
        title={landing.interior.blogTitle}
      />
    </SitePage>
  );
}
