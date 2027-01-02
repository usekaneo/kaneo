import { config } from "dotenv-mono";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  accountTableRelations,
  activityTableRelations,
  apikeyTableRelations,
  assetTableRelations,
  columnTableRelations,
  commentTableRelations,
  customFieldDefinitionTableRelations,
  customFieldValueTableRelations,
  externalLinkTableRelations,
  githubIntegrationTableRelations,
  integrationTableRelations,
  invitationTableRelations,
  labelTableRelations,
  notificationTableRelations,
  projectGroupTableRelations,
  projectTableRelations,
  sessionTableRelations,
  taskRelationTableRelations,
  taskReminderSentTableRelations,
  taskTableRelations,
  teamMemberTableRelations,
  teamTableRelations,
  timeEntryTableRelations,
  userNotificationPreferenceTableRelations,
  userNotificationWorkspaceProjectTableRelations,
  userNotificationWorkspaceRuleTableRelations,
  userTableRelations,
  verificationTableRelations,
  workflowRuleTableRelations,
  workspaceRoleTableRelations,
  workspaceTableRelations,
  workspaceUserTableRelations,
} from "./relations";
import { resolveDatabaseConfig } from "./resolve-database-url";
import {
  dataMigrationTable,
  storageCleanupTable,
  accountTable,
  activityTable,
  adminAuditLogTable,
  instanceEmailTable,
  instanceRoleTable,
  instanceSettingsTable,
  instanceWebhookTable,
  instanceWebhookDeliveryTable,
  apikeyTable,
  assetTable,
  billingEventTable,
  billingReminderSentTable,
  calendarFeedTable,
  columnTable,
  commentTable,
  customFieldDefinitionTable,
  customFieldValueTable,
  detachedGithubIssueTable,
  deviceCodeTable,
  externalLinkTable,
  githubImportTable,
  tangledIntegrationStateTable,
  tangledTaskOwnershipTable,
  githubIntegrationTable,
  importRunTable,
  integrationTable,
  invitationTable,
  jobLeaseTable,
  labelDeletionTable,
  labelTable,
  mcpOauthStateTable,
  notificationTable,
  pluginStorageTable,
  projectGroupTable,
  projectTable,
  savedViewTable,
  sessionTable,
  taskDescriptionNotificationTable,
  taskRelationTable,
  taskReminderSentTable,
  taskCoAssigneeTable,
  taskTable,
  teamMemberTable,
  teamTable,
  timeEntryTable,
  trialGrantTable,
  userAvatarTable,
  userNotificationPreferenceTable,
  userNotificationWorkspaceProjectTable,
  userNotificationWorkspaceRuleTable,
  userTable,
  verificationTable,
  workflowRuleTable,
  workspaceBillingTable,
  workspacePluginTable,
  workspaceRoleTable,
  workspaceMemberAccessTable,
  workspaceMemberProjectTable,
  workspaceTable,
  workspaceUserTable,
} from "./schema";

config();

export const schema = {
  dataMigrationTable,
  storageCleanupTable,
  accountTable,
  adminAuditLogTable,
  instanceEmailTable,
  instanceRoleTable,
  instanceSettingsTable,
  instanceWebhookTable,
  instanceWebhookDeliveryTable,
  assetTable,
  activityTable,
  apikeyTable,
  billingReminderSentTable,
  billingEventTable,
  calendarFeedTable,
  workspaceBillingTable,
  columnTable,
  commentTable,
  detachedGithubIssueTable,
  deviceCodeTable,
  externalLinkTable,
  githubIntegrationTable,
  githubImportTable,
  tangledIntegrationStateTable,
  tangledTaskOwnershipTable,
  importRunTable,
  integrationTable,
  invitationTable,
  jobLeaseTable,
  labelDeletionTable,
  labelTable,
  mcpOauthStateTable,
  notificationTable,
  pluginStorageTable,
  projectGroupTable,
  projectTable,
  savedViewTable,
  sessionTable,
  taskDescriptionNotificationTable,
  taskRelationTable,
  taskReminderSentTable,
  taskCoAssigneeTable,
  taskTable,
  teamMemberTable,
  teamTable,
  timeEntryTable,
  trialGrantTable,
  userTable,
  userAvatarTable,
  userNotificationPreferenceTable,
  userNotificationWorkspaceProjectTable,
  userNotificationWorkspaceRuleTable,
  verificationTable,
  workflowRuleTable,
  workspacePluginTable,
  workspaceRoleTable,
  workspaceMemberAccessTable,
  workspaceMemberProjectTable,
  workspaceTable,
  workspaceUserTable,
  accountTableRelations,
  assetTableRelations,
  activityTableRelations,
  apikeyTableRelations,
  columnTableRelations,
  commentTableRelations,
  externalLinkTableRelations,
  githubIntegrationTableRelations,
  integrationTableRelations,
  invitationTableRelations,
  labelTableRelations,
  notificationTableRelations,
  projectGroupTableRelations,
  projectTableRelations,
  sessionTableRelations,
  taskRelationTableRelations,
  taskReminderSentTableRelations,
  taskTableRelations,
  teamMemberTableRelations,
  teamTableRelations,
  timeEntryTableRelations,
  userTableRelations,
  userNotificationPreferenceTableRelations,
  userNotificationWorkspaceProjectTableRelations,
  userNotificationWorkspaceRuleTableRelations,
  verificationTableRelations,
  workflowRuleTableRelations,
  workspaceRoleTableRelations,
  workspaceTableRelations,
  workspaceUserTableRelations,
  customFieldDefinitionTable,
  customFieldValueTable,
  customFieldDefinitionTableRelations,
  customFieldValueTableRelations,
};

type DatabaseInstance = ReturnType<typeof drizzle<typeof schema>>;

let pool: Pool | undefined;
let dbInstance: DatabaseInstance | undefined;

export function getDatabasePool(): Pool {
  if (!pool) {
    const config = resolveDatabaseConfig();
    pool = new Pool({
      connectionString: config.connectionString,
      // Fail fast when Railway's internal network is slow rather than hanging
      // indefinitely and blocking every API request.
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      max: config.poolMax,
    });
    pool.on("connect", (client) => {
      // A disconnect rejects active queries and also emits an error on the client.
      // The pool only listens on the client while it is idle.
      client.on("error", () => {});
    });
    pool.on("error", (error) => {
      console.warn("Idle PostgreSQL connection failed", { name: error.name });
    });
  }

  return pool;
}

export function getDatabase(): DatabaseInstance {
  if (!dbInstance) {
    dbInstance = drizzle(getDatabasePool(), {
      schema,
    });
  }

  return dbInstance;
}

const db = new Proxy({} as DatabaseInstance, {
  get(_target, property, receiver) {
    const value = Reflect.get(getDatabase(), property, receiver);

    if (typeof value === "function") {
      return value.bind(getDatabase());
    }

    return value;
  },
});

export default db;
