import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageIntro } from "@/components/landing/page-intro";
import { BlogIndex } from "@/components/landing/blog-index";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import {
  blogCategoryPath,
  categories,
  getPostsByCategory,
  getUsedCategories,
} from "@/lib/blog";
import { withSocialMetadata } from "@/lib/metadata";

type Params = { category: string };

export function generateStaticParams(): Params[] {
  return getUsedCategories().map((category) => ({ category: category.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { category: slug } = await params;
  const category = categories.get(slug);
  if (!category) return {};

  return withSocialMetadata({
    title: `${category.name} articles on the Kaneo blog`,
    description: category.description,
    alternates: { canonical: blogCategoryPath(category.slug) },
  });
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { category: slug } = await params;
  const category = categories.get(slug);
  if (!category) notFound();

  const posts = getPostsByCategory(category.slug);

  return (
    <SitePage
      header={
        <PageIntro
          description={category.description}
          eyebrow={
            <a href="/blog" className="hover:underline">
              Blog
            </a>
          }
          title={category.name}
        />
      }
    >
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Blog", path: "/blog" },
          { name: category.name, path: blogCategoryPath(category.slug) },
        ])}
      />
      <BlogIndex
        activeSlug={category.slug}
        categories={getUsedCategories()}
        posts={posts}
      />
    </SitePage>
  );
}
