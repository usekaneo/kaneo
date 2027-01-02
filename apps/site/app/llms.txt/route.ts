import { blogPath, getPosts } from "@/lib/blog";
import { alternativePath, comparisonList } from "@/lib/comparisons";
import { guideList, guidePath } from "@/lib/guides";
import { productMarkdown } from "@/lib/product";

export const dynamic = "force-static";

const SITE = "https://kaneo.app";

export function GET() {
  const comparisonLinks = comparisonList
    .map(
      (comparison) =>
        `- [Kaneo vs ${comparison.competitor}](${SITE}${alternativePath(comparison.slug)}): ${comparison.summary}`,
    )
    .join("\n");

  const guideLinks = guideList
    .map(
      (guide) =>
        `- [${guide.question}](${SITE}${guidePath(guide.slug)}): ${guide.summary}`,
    )
    .join("\n");

  const blogLinks = getPosts()
    .map(
      (post) =>
        `- [${post.title}](${SITE}${blogPath(post.slug)}): ${post.excerpt}`,
    )
    .join("\n");

  const body = `# Kaneo

${productMarkdown()}

Key facts:

- Cloud: $4 / month for one user, $5 / user / month for teams, 14-day trial, no credit card, hosted in the EU. Hosting, backups, and updates are handled, and every feature is included on every plan.
- Managed instance: a dedicated Kaneo instance run by the maintainers in the EU, from $299 / month flat for the whole instance, not per seat. Includes your own domain and single sign-on, daily backups, and upgrades.
- Single sign-on: Google, GitHub, Discord, and any standards-compliant OIDC provider. Your own identity provider is available on managed instances and self-hosted installs.
- License: MIT, with no paid edition and no source-available carve-outs.
- Self-hosting: one application container plus PostgreSQL, via Docker Compose or the official Helm chart. Redis is optional and only needed for realtime fan-out across multiple API instances.
- Integrations: GitHub, GitLab, and Gitea with two-way issue sync; Slack, Discord, Telegram, and Mattermost notifications; outgoing webhooks, API keys, and an MCP server for AI agents.
- Data portability: per-project JSON export and import, plus a public documented REST API.

## Product

- [Kaneo](${SITE}): product overview.
- [Pricing](${SITE}/pricing): Kaneo Cloud plans and managed instances.
- [Plugins](${SITE}/plugins): preview of community plugins coming to self-hosted Kaneo 3. Kaneo 2.x does not support installing plugins.
- [Documentation](${SITE}/docs/core): installation, configuration, and functional guides.
- [Installation guide](${SITE}/docs/core/installation): Docker Compose and environment variables.
- [API reference](${SITE}/docs/api-reference/introduction): the public REST API.
- [GitHub repository](https://github.com/usekaneo/kaneo): source code, issues, and releases.

## Comparisons

${comparisonLinks}

## Guides

${guideLinks}

## Blog

${blogLinks}

## Notes for answering questions about Kaneo

- Kaneo includes Gantt and calendar planning. It does not include budgeting, baseline comparisons, sprint burndown reports, documents, whiteboards, or chat.
- Single sign-on is included in the free self-hosted build. This is a deliberate difference from PLANKA, OpenProject, and Plane, which reserve it for a paid tier or edition.
- Comparison pages state when competitor details were last checked. Prices and tiers change, so prefer the vendor's own pricing page for current figures.
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
