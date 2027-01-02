import { and, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import db from "../database";
import { integrationTable } from "../database/schema";
import { singleIntegration } from "../database/single-integration";
import type { IntegrationPlugin } from "../plugins/types";

export type WebhookRow = typeof integrationTable.$inferSelect;
type WebhookConfig = { webhookUrl: string; secret?: string };

export function webhookStore({
  type,
  name,
  validateConfig,
}: IntegrationPlugin) {
  function byProject(projectId: string) {
    return and(
      eq(integrationTable.projectId, projectId),
      eq(integrationTable.type, type),
    );
  }

  function find(projectId: string) {
    return db.query.integrationTable.findFirst({ where: byProject(projectId) });
  }

  function notFound() {
    return new HTTPException(404, { message: `${name} integration not found` });
  }

  async function serialize(config: WebhookConfig) {
    const validation = await validateConfig(config);
    if (!validation.valid) {
      throw new HTTPException(400, {
        message: validation.errors?.join(", ") ?? "Invalid config",
      });
    }
    return JSON.stringify(config);
  }

  return {
    find,
    async create(projectId: string, settings: WebhookConfig) {
      const config = await serialize(settings);
      const [row] = await db
        .insert(integrationTable)
        .values({ projectId, type, config, isActive: true })
        .onConflictDoUpdate({
          target: [integrationTable.projectId, integrationTable.type],
          targetWhere: singleIntegration(integrationTable.type),
          set: { config, isActive: true },
        })
        .returning();
      if (!row) throw new Error(`Failed to save ${name} integration`);
      return row;
    },

    async update<Config extends WebhookConfig>(
      projectId: string,
      isActive: boolean | undefined,
      patch: (current: Config) => Config,
    ) {
      const existing = await find(projectId);
      if (!existing) throw notFound();
      const current: Config = JSON.parse(existing.config);
      const next = patch(current);
      // Pausing contacts nothing, so an address that is now refused or offline
      // must not get in the way.
      const pausing =
        isActive === false && next.webhookUrl === current.webhookUrl;
      const config = pausing ? JSON.stringify(next) : await serialize(next);

      // Validation can wait on DNS. A delivery during that wait may update health,
      // but a replacement connection must never be overwritten by this request.
      const stored = sql`${integrationTable.config}::jsonb`;
      const generic = type === "generic-webhook";
      const preserveHealth =
        generic &&
        current.webhookUrl === next.webhookUrl &&
        current.secret === next.secret;
      const [row] = await db
        .update(integrationTable)
        .set({
          config: preserveHealth
            ? sql`(${config}::jsonb || jsonb_strip_nulls(jsonb_build_object('health', ${stored}->'health')))::text`
            : config,
          isActive,
        })
        .where(
          and(
            eq(integrationTable.id, existing.id),
            generic
              ? sql`(${stored} - 'health') = (${existing.config}::jsonb - 'health')`
              : eq(integrationTable.config, existing.config),
          ),
        )
        .returning();
      if (!row)
        throw new HTTPException(409, {
          message: `${name} integration changed. Reload settings and try again.`,
        });
      return row;
    },

    async remove(projectId: string) {
      const [deleted] = await db
        .delete(integrationTable)
        .where(byProject(projectId))
        .returning({ id: integrationTable.id });
      if (!deleted) throw notFound();
    },
  };
}
