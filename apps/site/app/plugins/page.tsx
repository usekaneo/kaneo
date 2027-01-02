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
  title: "Kaneo 3 plugin preview",
  description:
    "Preview community plugins coming to self-hosted Kaneo 3. See how they’ll add views, task panels, pages, commands and server code.",
  alternates: { canonical: "/plugins" },
});

const notes = [
  {
    title: "Turned on per workspace",
    body: "In Kaneo 3, operators will add community plugins in one config file. Each workspace will decide which ones to turn on.",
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
          description="You’ll be able to extend your self-hosted instance with npm packages. Gantt, already a standard view in Kaneo 2.53, will ship as a built-in plugin."
          size="xl"
          title="Plugins are coming in Kaneo 3"
        >
          <div className="mt-9 flex flex-wrap gap-3">
            <Action href={pluginLinks.docs} tone="ink">
              Preview the plugin docs
            </Action>
            <Action href={pluginLinks.writing} tone="outline">
              Read the developer guide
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
            A plugin will be able to add any combination of these five features.
            Turning it off will hide the features and keep the data.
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
        description="A Kaneo maintainer checks each listing and its npm package. This review doesn’t cover every line of code. Community plugins will have full access to your self-hosted instance, so only install packages you trust."
        id="community-plugins"
        link={
          hasPlugins
            ? { href: pluginLinks.getListed, label: "Get your plugin listed" }
            : undefined
        }
        title="Community plugins for Kaneo 3"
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
