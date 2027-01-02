import {
  discordIntegration,
  mattermostIntegration,
  slackIntegration,
} from "./chat-webhook-integration";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { ApiEnvironment } from "./api-environment";
import { dispatchPluginRoute, pluginRoutes } from "./plugin-host";
import { integrationPlugins } from "./plugins";
import integrationSync from "./integration-sync";
import activity from "./activity";
import admin from "./admin";
import billing from "./billing";
import calendarFeed from "./calendar-feed";
import column from "./column";
import comment from "./comment";
import customField from "./custom-field";
import externalLink from "./external-link";
import genericWebhookIntegration from "./generic-webhook-integration";
import giteaIntegration from "./gitea-integration";
import githubIntegration from "./github-integration";
import gitlabIntegration from "./gitlab-integration";
import importRoutes from "./import";
import invitation from "./invitation";
import label from "./label";
import notification from "./notification";
import notificationPreferences from "./notification-preferences";
import oauth from "./oauth";
import project from "./project";
import savedView from "./saved-view";
import search from "./search";
import task from "./task";
import taskAttachment from "./task-attachment";
import taskRelation from "./task-relation";
import tangledIntegration from "./tangled-integration";
import telegramIntegration from "./telegram-integration";
import timeEntry from "./time-entry";
import user from "./user";
import workflowRule from "./workflow-rule";
import workspace from "./workspace";
import { requireIntegrationProviderEnabled } from "./instance-settings/require-integration-provider-enabled";

export function registerAuthenticatedRoutes(api: OpenAPIHono<ApiEnvironment>) {
  const oauthApi = api.route("/oauth", oauth);

  const billingApi = api.route("/billing", billing);
  const projectApi = api.route("/project", project);
  const calendarFeedApi = api.route("/calendar-feed", calendarFeed);
  const taskApi = api.route("/task", task);
  const columnApi = api.route("/column", column);
  const activityApi = api.route("/activity", activity);
  const commentApi = api.route("/comment", comment);
  const timeEntryApi = api.route("/time-entry", timeEntry);
  const labelApi = api.route("/label", label);
  const notificationApi = api.route("/notification", notification);
  const notificationPreferencesApi = api.route(
    "/notification-preferences",
    notificationPreferences,
  );
  const savedViewApi = api.route("/saved-view", savedView);
  const searchApi = api.route("/search", search);
  // Turned-off providers: registered before their routes so they run first.
  // Inbound provider webhooks are mounted earlier and answer on their own;
  // their work is skipped through `activeIntegrationCondition`.
  for (const { type } of integrationPlugins) {
    api.use(`/${type}-integration/*`, requireIntegrationProviderEnabled(type));
  }
  // Saving sync rules and resuming paused links write through the provider.
  const syncProvider = requireIntegrationProviderEnabled((c) =>
    c.req.param("provider"),
  );
  api.use("/integration-sync/project/:projectId/:provider", syncProvider);
  api.use("/integration-sync/project/:projectId/:provider/*", syncProvider);
  const integrationSyncApi = api.route("/integration-sync", integrationSync);
  const githubIntegrationApi = api.route(
    "/github-integration",
    githubIntegration,
  );
  const giteaIntegrationApi = api.route("/gitea-integration", giteaIntegration);
  const tangledIntegrationApi = api.route(
    "/tangled-integration",
    tangledIntegration,
  );
  const gitlabIntegrationApi = api.route(
    "/gitlab-integration",
    gitlabIntegration,
  );
  const genericWebhookIntegrationApi = api.route(
    "/generic-webhook-integration",
    genericWebhookIntegration,
  );
  const discordIntegrationApi = api.route(
    "/discord-integration",
    discordIntegration,
  );
  const mattermostIntegrationApi = api.route(
    "/mattermost-integration",
    mattermostIntegration,
  );
  const slackIntegrationApi = api.route("/slack-integration", slackIntegration);
  const telegramIntegrationApi = api.route(
    "/telegram-integration",
    telegramIntegration,
  );
  const taskRelationApi = api.route("/task-relation", taskRelation);
  const taskAttachmentApi = api.route("/task-attachment", taskAttachment);
  const externalLinkApi = api.route("/external-link", externalLink);
  const workflowRuleApi = api.route("/workflow-rule", workflowRule);
  const invitationApi = api.route("/invitation", invitation);
  const workspaceApi = api.route("/workspace", workspace);
  const customFieldApi = api.route("/custom-field", customField);
  const importApi = api.route("/import", importRoutes);
  const userApi = api.route("/user", user);
  const adminApi = api.route("/admin", admin);
  const pluginApi = api.route("/plugins", pluginRoutes);
  api.all("/plugins/:pluginId/*", dispatchPluginRoute);

  return {
    oauthApi,
    billingApi,
    projectApi,
    calendarFeedApi,
    taskApi,
    columnApi,
    activityApi,
    commentApi,
    timeEntryApi,
    labelApi,
    notificationApi,
    notificationPreferencesApi,
    savedViewApi,
    searchApi,
    integrationSyncApi,
    githubIntegrationApi,
    giteaIntegrationApi,
    tangledIntegrationApi,
    gitlabIntegrationApi,
    genericWebhookIntegrationApi,
    discordIntegrationApi,
    mattermostIntegrationApi,
    slackIntegrationApi,
    telegramIntegrationApi,
    taskRelationApi,
    taskAttachmentApi,
    externalLinkApi,
    workflowRuleApi,
    invitationApi,
    workspaceApi,
    customFieldApi,
    importApi,
    userApi,
    adminApi,
    pluginApi,
  };
}
