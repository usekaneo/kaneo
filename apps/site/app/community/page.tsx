import type { Metadata } from "next";
import { Action } from "@/components/brand/action";
import { CommunityProjectCard } from "@/components/landing/community-project-card";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { PageSection } from "@/components/landing/page-section";
import { SitePage } from "@/components/landing/site-page";
import { TextLink } from "@/components/landing/text-link";
import { communityProjects } from "@/lib/community";
import { withSocialMetadata } from "@/lib/metadata";
import { docsHref } from "@/lib/site-links";

export const metadata: Metadata = withSocialMetadata({
  title: "Community projects",
  description:
    "Open-source tools the Kaneo community builds and maintains, from an email-to-task service to a one-command installer for Proxmox VE.",
  alternates: { canonical: "/community" },
});

const starts = [
  {
    href: docsHref("/core/plugins/writing-plugins"),
    label: "Kaneo 3 plugin preview",
    body: "See how the upcoming release will let you add views, task panels, pages, commands and server code to a self-hosted instance.",
  },
  {
    href: docsHref("/api-reference/introduction"),
    label: "Public API",
    body: "Create and update tasks, projects, and comments from your own scripts with a personal API key.",
  },
  {
    href: docsHref("/core/integrations/mcp"),
    label: "MCP server",
    body: "Let an AI client you already use read and change work in your workspace.",
  },
  {
    href: docsHref("/core/integrations/outgoing-webhooks"),
    label: "Outgoing webhooks",
    body: "Post task activity from a project to your own HTTP endpoint as it happens.",
  },
];

export default function Page() {
  return (
    <SitePage
      header={
        <PageIntro
          description="Open-source tools that people have made for Kaneo and keep running."
          title="Community projects"
        />
      }
    >
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Community projects", path: "/community" },
        ])}
      />
      <PageSection>
        <h2 className="sr-only">Community projects</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {communityProjects.map((project) => (
            <CommunityProjectCard key={project.href} project={project} />
          ))}
        </div>
      </PageSection>

      <PageSection
        className="grid gap-12 lg:grid-cols-[1fr_1.3fr] lg:gap-20"
        tone="fog"
      >
        <div>
          <h2 className="display display-lg">Built something with Kaneo?</h2>
          <p className="mt-6 max-w-md text-lg text-muted-foreground leading-relaxed">
            Open an issue on GitHub with a link and a sentence about what it
            does, and we will add it here. Review any project before you give it
            an API key or point it at a production instance.
          </p>
          <Action
            className="mt-8"
            href="https://github.com/usekaneo/kaneo/issues/new"
            rel="noreferrer"
            target="_blank"
          >
            Share your project
          </Action>
        </div>
        <ul className="border-foreground border-t-2">
          {starts.map(({ href, label, body }) => (
            <li className="border-b py-6" key={href}>
              <TextLink className="text-lg" href={href}>
                {label}
              </TextLink>
              <p className="mt-2 text-muted-foreground leading-relaxed">
                {body}
              </p>
            </li>
          ))}
        </ul>
      </PageSection>
    </SitePage>
  );
}
