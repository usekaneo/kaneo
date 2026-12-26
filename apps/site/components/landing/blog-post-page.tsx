import { SitePage } from "@/components/landing/site-page";
import { formatDate } from "@/lib/format-date";
import type { BlogPost } from "@/lib/blog/types";
import { blogCategoryPath, blogPath } from "@/lib/blog/types";
import { BlogByline } from "./blog-byline";
import { BlogCta } from "./blog-cta";
import { BlogPostCard } from "./blog-post-card";
import { BlogToc } from "./blog-toc";
import { breadcrumbJsonLd, JsonLd } from "./json-ld";
import { PageIntro } from "./page-intro";
import { PageSection } from "./page-section";

const SITE = "https://kaneo.app";

/**
 * Splits the rendered body just before the nth <h2> so a call to action can sit
 * mid-article, where it is read, rather than only after 3,000 words.
 */
function splitBeforeHeading(html: string, occurrence: number) {
  let at = -1;

  for (let found = 0; found < occurrence; found += 1) {
    at = html.indexOf("<h2", at + 1);
    if (at === -1) return [html, ""] as const;
  }

  return [html.slice(0, at), html.slice(at)] as const;
}

export function BlogPostPage({
  post,
  related,
}: {
  post: BlogPost;
  related: BlogPost[];
}) {
  const path = blogPath(post.slug);
  const [opening, remainder] = splitBeforeHeading(post.html, 3);

  return (
    <SitePage>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Blog", path: "/blog" },
          {
            name: post.category.name,
            path: blogCategoryPath(post.category.slug),
          },
          { name: post.title, path },
        ])}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.title,
          description: post.description,
          datePublished: post.date,
          dateModified: post.updatedOn ?? post.date,
          articleSection: post.category.name,
          image: `${SITE}${post.image}`,
          inLanguage: "en",
          mainEntityOfPage: `${SITE}${path}`,
          wordCount: post.markdown.split(/\s+/).filter(Boolean).length,
          author: {
            "@type": "Person",
            name: post.author.name,
            jobTitle: post.author.role,
            ...(post.author.url ? { url: post.author.url } : {}),
          },
          publisher: {
            "@type": "Organization",
            name: "Kaneo",
            url: SITE,
            logo: `${SITE}/logo-512.png`,
          },
        }}
      />
      <div className="wrap pt-12 md:pt-20">
        <PageIntro
          description={post.description}
          eyebrow={
            <div className="flex flex-wrap items-center gap-2">
              <a className="hover:underline" href="/blog">
                Blog
              </a>
              <span aria-hidden="true">/</span>
              <a
                className="hover:underline"
                href={blogCategoryPath(post.category.slug)}
              >
                {post.category.name}
              </a>
            </div>
          }
          title={post.title}
        >
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <BlogByline author={post.author} />
            <p className="text-muted-foreground text-sm">
              <time dateTime={post.date}>{formatDate(post.date)}</time>
              {" · "}
              {post.readingTimeMinutes} min read
            </p>
          </div>
        </PageIntro>
      </div>

      <div className="wrap mt-12 border-foreground border-t-2 pt-10 pb-16 md:mt-16 md:pt-16 md:pb-24 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-20">
        <article className="w-full max-w-3xl">
          <div
            className="blog-prose"
            // eslint-disable-next-line react/no-danger -- post bodies are trusted markdown files in this repository, rendered to HTML at build time.
            dangerouslySetInnerHTML={{ __html: opening }}
          />

          {remainder ? (
            <>
              <div className="mt-14">
                <BlogCta />
              </div>
              <div
                className="blog-prose mt-14"
                // eslint-disable-next-line react/no-danger -- post bodies are trusted markdown files in this repository, rendered to HTML at build time.
                dangerouslySetInnerHTML={{ __html: remainder }}
              />
            </>
          ) : null}

          {post.updatedOn ? (
            <p className="mt-10 text-muted-foreground text-sm">
              Last updated {formatDate(post.updatedOn)}.
            </p>
          ) : null}
        </article>

        <aside className="max-lg:hidden">
          <div className="sticky top-8 max-h-[calc(100dvh-4rem)] overflow-y-auto">
            <BlogToc entries={post.toc} />
          </div>
        </aside>
      </div>

      {related.length > 0 ? (
        <PageSection title="Keep reading" tone="fog">
          <div className="grid gap-3 md:grid-cols-3">
            {related.map((item) => (
              <BlogPostCard key={item.slug} post={item} />
            ))}
          </div>
        </PageSection>
      ) : null}
    </SitePage>
  );
}
