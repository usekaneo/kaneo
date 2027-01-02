import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import db from "../../database";
import { integrationTable, projectTable } from "../../database/schema";
import { addRepositoryIntegration } from "../../integrations/repositories/add-repository-integration";
import { findReconnectable } from "../../integrations/repositories/find-reconnectable";
import { listRepositoryIntegrations } from "../../integrations/repositories/list-repository-integrations";
import {
  gitlabRepositoryKey,
  savedRepositoryKey,
} from "../../integrations/repositories/repository-key";
import {
  type GitlabConfig,
  type GitlabTokenType,
  getDefaultGitlabConfig,
  validateGitlabConfig,
} from "../../plugins/gitlab/config";
import {
  createGitlabClient,
  GitlabApiError,
  verifyGitlabToken,
} from "../../plugins/gitlab/utils/gitlab-api";
import {
  parseGitlabBaseUrl,
  parseGitlabProjectPath,
} from "../utils/normalize-input";
import { reusableGitlabToken } from "../utils/reusable-token";

function pickSettings(config: Partial<GitlabConfig>): Partial<GitlabConfig> {
  const settings: Partial<GitlabConfig> = {};
  if (config.branchPattern !== undefined) {
    settings.branchPattern = config.branchPattern;
  }
  if (config.customBranchRegex !== undefined) {
    settings.customBranchRegex = config.customBranchRegex;
  }
  if (config.commentTaskLinkOnGitlabIssue !== undefined) {
    settings.commentTaskLinkOnGitlabIssue = config.commentTaskLinkOnGitlabIssue;
  }
  if (config.statusTransitions !== undefined) {
    settings.statusTransitions = config.statusTransitions;
  }
  if (config.createIssues !== undefined) {
    settings.createIssues = config.createIssues;
  }
  if (config.syncRules !== undefined) settings.syncRules = config.syncRules;
  return settings;
}

async function createGitlabIntegration({
  projectId,
  baseUrl,
  accessToken,
  tokenType,
  projectPath,
}: {
  projectId: string;
  baseUrl: string;
  accessToken: string | undefined;
  tokenType: GitlabTokenType;
  projectPath: string;
}) {
  const project = await db.query.projectTable.findFirst({
    where: eq(projectTable.id, projectId),
  });

  if (!project) {
    throw new HTTPException(404, { message: "Project not found" });
  }

  const normalizedBase = parseGitlabBaseUrl(baseUrl);
  const normalizedPath = parseGitlabProjectPath(projectPath);

  const key = gitlabRepositoryKey({
    baseUrl: normalizedBase,
    projectPath: normalizedPath,
  });
  const isSameRepository = (row: { config: string }) =>
    savedRepositoryKey(row.config, gitlabRepositoryKey) === key;
  const connected = await listRepositoryIntegrations(projectId, "gitlab");
  const existingIntegration = findReconnectable(
    connected,
    key,
    gitlabRepositoryKey,
  );

  let previousConfig: Partial<GitlabConfig> = {};
  if (existingIntegration) {
    try {
      previousConfig = JSON.parse(existingIntegration.config) as GitlabConfig;
    } catch (error) {
      console.warn("Failed to parse existing GitLab integration config", {
        integrationId: existingIntegration.id,
        error,
      });
    }
  }

  const resolvedToken =
    accessToken?.trim() ||
    reusableGitlabToken(
      existingIntegration ? [existingIntegration, ...connected] : connected,
      normalizedBase,
    );

  if (!resolvedToken) {
    throw new HTTPException(400, {
      message: "Access token is required",
    });
  }

  try {
    await verifyGitlabToken(normalizedBase, resolvedToken, tokenType);

    const client = createGitlabClient({
      baseUrl: normalizedBase,
      accessToken: resolvedToken,
      tokenType,
    });
    await client.getProject(normalizedPath);
  } catch (error) {
    if (error instanceof GitlabApiError) {
      throw new HTTPException((error.status || 400) as ContentfulStatusCode, {
        message: error.message,
      });
    }
    throw error;
  }

  const allGitlab = await db.query.integrationTable.findMany({
    where: eq(integrationTable.type, "gitlab"),
  });

  for (const integration of allGitlab) {
    if (integration.projectId === projectId || !integration.isActive) {
      continue;
    }
    try {
      const config = JSON.parse(integration.config) as Partial<GitlabConfig>;
      if (gitlabRepositoryKey(config) === key) {
        throw new HTTPException(409, {
          message: `Project ${normalizedPath} on this GitLab instance is already linked to another project`,
        });
      }
    } catch (error) {
      if (error instanceof HTTPException) {
        throw error;
      }
      console.warn(
        "Skipping invalid GitLab integration config during conflict check",
        {
          integrationId: integration.id,
          error,
        },
      );
    }
  }

  const webhookSecret =
    previousConfig.webhookSecret ?? randomBytes(24).toString("hex");

  const config: GitlabConfig = {
    ...getDefaultGitlabConfig(
      normalizedBase,
      resolvedToken,
      tokenType,
      normalizedPath,
      webhookSecret,
    ),
    ...pickSettings(previousConfig),
  };

  const validation = await validateGitlabConfig(config);
  if (!validation.valid) {
    throw new HTTPException(400, {
      message: validation.errors?.join(", ") ?? "Invalid config",
    });
  }

  if (existingIntegration) {
    const [updated] = await db
      .update(integrationTable)
      .set({
        config: JSON.stringify(config),
        isActive: true,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(integrationTable.id, existingIntegration.id),
          eq(integrationTable.config, existingIntegration.config),
        ),
      )
      .returning();

    if (!updated) {
      throw new HTTPException(409, {
        message: "GitLab integration changed; refresh before reconnecting",
      });
    }

    return {
      id: updated.id,
      projectId: updated.projectId,
      baseUrl: normalizedBase,
      projectPath: normalizedPath,
      tokenType,
      webhookSecret,
      isActive: updated.isActive,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  const newIntegration = await addRepositoryIntegration({
    projectId,
    provider: "gitlab",
    config,
    isSameRepository,
  });

  return {
    id: newIntegration.id,
    projectId: newIntegration.projectId,
    baseUrl: normalizedBase,
    projectPath: normalizedPath,
    tokenType,
    webhookSecret,
    isActive: newIntegration.isActive,
    createdAt: newIntegration.createdAt,
    updatedAt: newIntegration.updatedAt,
  };
}

export default createGitlabIntegration;
