import { SitePage } from "@/components/landing/site-page";
import type { Metadata } from "next";
import { breadcrumbJsonLd, JsonLd } from "@/components/landing/json-ld";
import { PageIntro } from "@/components/landing/page-intro";
import { PluginCard } from "@/components/landing/plugin-card";
import { PluginCatalogEmpty } from "@/components/landing/plugin-catalog-empty";
import { PluginExplorer } from "@/components/homepage/plugin-explorer";
import { PluginSteps } from "@/components/homepage/plugin-steps";
import { Action } from "@/components/brand/action";
import { PageSection } from "@/components/landing/page-section";
import { TextLink } from "@/components/landing/text-link";
import { withSocialMetadata } from "@/lib/metadata";
import { catalogPlugins, pluginLinks } from "@/lib/plugins";

export const metadata: Metadata = withSocialMetadata({
  title: "Plugins",
  description:
    "Community plugins for self-hosted Kaneo. Add views, task panels, pages, and commands to your instance, or build a plugin and get it listed.",
  alternates: { canonical: "/plugins" },
});

const notes = [
  {
    title: "Turned on per workspace",
    body: "Operators add plugins to their instance in one config file. Each workspace then decides which ones to turn on, and plugins stay off until it does.",
  },
  {
    title: "Report a problem",
    body: "Report a security issue privately, never in a public issue. For anything else, open an issue on GitHub that names the package. Details are in the",
    link: {
      href: `${pluginLinks.getListed}#report-a-problem-plugin`,
      label: "catalog guide",
    },
  },
  {
    title: "Removal",
    body: "A plugin leaves the list when its maintainers ask, when it stops meeting the requirements, or right away if it is malicious. Instances that already use it keep it installed.",
  },
];

export default function PluginsPage() {
  const hasPlugins = catalogPlugins.length > 0;

  return (
    <SitePage
      header={
        <PageIntro
          description="Plugins are npm packages that add views, task panels, pages, commands and server code to the Kaneo you host. Our own Gantt chart is one of them."
          size="xl"
          title="Plugins for Kaneo"
        >
          <div className="mt-9 flex flex-wrap gap-3">
            <Action href={pluginLinks.docs} tone="ink">
              Read the plugin docs
            </Action>
            <Action href={pluginLinks.writing} tone="outline">
              Write a plugin
            </Action>
          </div>
        </PageIntro>
      }
    >
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Kaneo", path: "/" },
          { name: "Plugins", path: "/plugins" },
        ])}
      />
      <PageSection
        description={
          <span className="text-white/70">
            A plugin can use one of these or all five. When a workspace turns it
            off, they disappear and the data is kept.
          </span>
        }
        title="What a plugin can add"
        tone="ink"
      >
        <PluginExplorer />
        <div className="mt-16 border-white/15 border-t pt-12 md:mt-24">
          <PluginSteps />
        </div>
      </PageSection>

      <PageSection
        description="Listing is a light review, not a security audit. A Kaneo maintainer checks each entry and its npm package, not every line of code. Plugins run inside Kaneo with full access, so review a plugin before you add it."
        id="community-plugins"
        link={
          hasPlugins
            ? { href: pluginLinks.getListed, label: "Get your plugin listed" }
            : undefined
        }
        title="Community plugins"
      >
        {hasPlugins ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {catalogPlugins.map((plugin) => (
              <PluginCard key={plugin.package} plugin={plugin} />
            ))}
          </div>
        ) : (
          <PluginCatalogEmpty />
        )}
      </PageSection>

      <PageSection className="grid gap-10 md:grid-cols-3" tone="fog">
        {notes.map((note) => (
          <div key={note.title}>
            <h2 className="display display-sm">{note.title}</h2>
            <p className="mt-2.5 text-muted-foreground leading-relaxed">
              {note.body}
              {note.link ? (
                <>
                  {" "}
                  <TextLink className="text-foreground" href={note.link.href}>
                    {note.link.label}
                  </TextLink>
                  .
                </>
              ) : null}
            </p>
          </div>
        ))}
      </PageSection>
    </SitePage>
  );
}
