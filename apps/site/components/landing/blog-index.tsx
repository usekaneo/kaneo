import type { BlogCategory, BlogPost } from "@/lib/blog/types";
import { blogCategoryPath } from "@/lib/blog/types";
import { cn } from "@/lib/utils";
import { BlogPostCard } from "./blog-post-card";
import { PageIntro } from "./page-intro";

export function BlogCategoryFilter({
  categories,
  activeSlug,
}: {
  categories: BlogCategory[];
  activeSlug?: string;
}) {
  const chip =
    "inline-flex min-h-11 items-center rounded-full border px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4";

  return (
    <nav aria-label="Blog categories" className="flex shrink-0 flex-wrap gap-2">
      <a
        className={cn(
          chip,
          activeSlug
            ? "border-border/70 text-muted-foreground hover:bg-accent hover:text-foreground"
            : "border-transparent bg-primary text-primary-foreground",
        )}
        aria-current={!activeSlug ? "page" : undefined}
        href="/blog"
      >
        All posts
      </a>
      {categories.map((category) => (
        <a
          className={cn(
            chip,
            activeSlug === category.slug
              ? "border-transparent bg-primary text-primary-foreground"
              : "border-border/70 text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
          aria-current={activeSlug === category.slug ? "page" : undefined}
          href={blogCategoryPath(category.slug)}
          key={category.slug}
        >
          {category.name}
        </a>
      ))}
    </nav>
  );
}

export function BlogIndex({
  eyebrow,
  title,
  description,
  categories,
  activeSlug,
  featured,
  posts,
}: {
  eyebrow: string;
  title: string;
  description: string;
  categories: BlogCategory[];
  activeSlug?: string;
  featured?: BlogPost;
  posts: BlogPost[];
}) {
  return (
    <section className="px-6 py-12 md:py-20">
      <div className="mx-auto w-full max-w-[1200px]">
        <div className="flex flex-col items-start gap-6 md:flex-row md:items-end md:justify-between">
          <PageIntro
            eyebrow={activeSlug ? eyebrow : undefined}
            title={title}
            description={description}
          />
          <BlogCategoryFilter activeSlug={activeSlug} categories={categories} />
        </div>

        {featured || posts.length > 0 ? (
          <h2 className="sr-only">Posts</h2>
        ) : null}

        <div
          className={cn(
            "mt-10",
            featured &&
              "grid gap-8 lg:grid-cols-[7fr_5fr] lg:items-start lg:gap-12",
          )}
        >
          {featured ? <BlogPostCard featured post={featured} /> : null}
          {posts.length > 0 ? (
            <div className={cn(!featured && "grid gap-x-10 md:grid-cols-2")}>
              {posts.map((post) => (
                <BlogPostCard key={post.slug} post={post} />
              ))}
            </div>
          ) : null}
        </div>

        {!featured && posts.length === 0 ? (
          <p className="text-muted-foreground">
            Nothing here yet. Check back soon.
          </p>
        ) : null}
      </div>
    </section>
  );
}
