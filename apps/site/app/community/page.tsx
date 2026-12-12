import { landing } from "@/lib/landing";
import { docsHref } from "@/lib/site-links";
import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { CommunityProjectCard } from "@/components/landing/community-project-card";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { SectionSeparator } from "@/components/landing/section-separator";
import { Button } from "@/components/ui/button";
import { communityProjects } from "@/lib/community";
import { withSocialMetadata } from "@/lib/metadata";

export const metadata: Metadata = withSocialMetadata({
  title: "Community projects",
  description:
    "Open-source tools the Kaneo community builds and maintains, from an email-to-task service to a one-command installer for Proxmox VE.",
  alternates: { canonical: "/community" },
});

export default function Page() {
  return (
    <SitePage>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Community projects", path: "/community" },
        ])}
      />
      <section className="px-6 pt-14 pb-16 md:pt-16 md:pb-20 ">
        <div className="mx-auto w-full max-w-[1200px]">
          <PageIntro
            title={landing.interior.communityTitle}
            description={landing.interior.communityLead}
          />

          <h2 className="sr-only">Community projects</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {communityProjects.map((project) => (
              <CommunityProjectCard key={project.href} project={project} />
            ))}
          </div>
        </div>
      </section>

      <SectionSeparator>
        <section className="px-6 py-12 md:py-16">
          <div className="mx-auto w-full max-w-[1200px]">
            <h2 className="font-medium text-2xl md:text-3xl">
              Built something with Kaneo?
            </h2>
            <p className="mt-4 max-w-2xl text-muted-foreground leading-relaxed">
              Open an issue on GitHub with a link and a sentence about what it
              does, and we will add it here. Review any project before you give
              it an API key or point it at a production instance.
            </p>
            <ul className="mt-6 max-w-2xl space-y-3 text-muted-foreground leading-relaxed">
              <li>
                <a
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                  href={docsHref("/api-reference/introduction")}
                >
                  Public API
                </a>
                : create and update tasks, projects, and comments from your own
                scripts with a personal API key.
              </li>
              <li>
                <a
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                  href={docsHref("/core/integrations/mcp")}
                >
                  MCP server
                </a>
                : let Claude, Cursor, and other AI clients read and change work
                in your workspace.
              </li>
              <li>
                <a
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                  href={docsHref("/core/integrations/outgoing-webhooks")}
                >
                  Outgoing webhooks
                </a>
                : post task activity from a project to your own HTTP endpoint as
                it happens.
              </li>
            </ul>
            <div className="mt-8">
              <Button
                variant="outline"
                size="lg"
                className="h-12 px-5 text-sm sm:h-12"
                render={
                  <a
                    href="https://github.com/usekaneo/kaneo/issues/new"
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                Share your project
              </Button>
            </div>
          </div>
        </section>
      </SectionSeparator>
    </SitePage>
  );
}
