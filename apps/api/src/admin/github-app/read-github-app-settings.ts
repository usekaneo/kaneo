import { and, count, eq, isNotNull, ne, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import db from "../../database";
import { accountTable, integrationTable } from "../../database/schema";
import { isGithubAppSetByEnv } from "../../instance-github/is-github-app-set-by-env";
import { readSavedGithubApp } from "../../instance-github/read-saved-github-app";
import { isGithubSsoConfigured } from "../../utils/github-sso-env";
import { hasLinkedCurrentApp } from "./has-linked-current-app";
import { publicUrls } from "./public-urls";

async function countConnectedProjects() {
  const [row] = await db
    .select({ value: count() })
    .from(integrationTable)
    .where(
      and(
        eq(integrationTable.type, "github"),
        eq(integrationTable.isActive, true),
      ),
    );
  return row?.value ?? 0;
}

async function countGithubOnlyUsers() {
  const other = alias(accountTable, "other_account");
  const [row] = await db
    .select({ value: sql<number>`count(distinct ${accountTable.userId})::int` })
    .from(accountTable)
    .where(
      and(
        eq(accountTable.providerId, "github"),
        notExists(
          db
            .select({ id: other.id })
            .from(other)
            .where(
              and(
                eq(other.userId, accountTable.userId),
                ne(other.providerId, "github"),
                or(
                  ne(other.providerId, "credential"),
                  isNotNull(other.password),
                ),
              ),
            ),
        ),
      ),
    );
  return row?.value ?? 0;
}

export async function readGithubAppSettings(userId: string) {
  const [app, connectedProjects, githubOnlyUsers] = await Promise.all([
    readSavedGithubApp(),
    countConnectedProjects(),
    countGithubOnlyUsers(),
  ]);
  return {
    lockedByEnv: isGithubAppSetByEnv(),
    signInLockedByEnv: isGithubSsoConfigured(),
    publicUrl: publicUrls() !== null,
    connectedProjects,
    githubOnlyUsers,
    app: app && {
      name: app.name,
      owner: app.owner,
      url: `https://github.com/apps/${app.slug}`,
      installUrl: `https://github.com/apps/${app.slug}/installations/new`,
      signInEnabled: app.signInEnabled,
      accountLinked: await hasLinkedCurrentApp(userId, app),
      createdAt: app.createdAt.toISOString(),
    },
  };
}
