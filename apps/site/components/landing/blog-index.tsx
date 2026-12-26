import type { BlogCategory, BlogPost } from "@/lib/blog/types";
import { BlogCategoryFilter } from "./blog-category-filter";
import { BlogPostCard } from "./blog-post-card";
import { PageSection } from "./page-section";

export function BlogIndex({
  categories,
  activeSlug,
  featured,
  posts,
}: {
  categories: BlogCategory[];
  activeSlug?: string;
  featured?: BlogPost;
  posts: BlogPost[];
}) {
  const empty = !featured && posts.length === 0;

  return (
    <PageSection>
      <BlogCategoryFilter activeSlug={activeSlug} categories={categories} />
      {empty ? (
        <p className="mt-10 text-lg text-muted-foreground">
          Nothing here yet. Check back soon.
        </p>
      ) : (
        <div className="mt-8 space-y-3">
          <h2 className="sr-only">Posts</h2>
          {featured ? <BlogPostCard featured post={featured} /> : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <BlogPostCard key={post.slug} post={post} />
            ))}
          </div>
        </div>
      )}
    </PageSection>
  );
}
