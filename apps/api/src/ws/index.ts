import { withBroadcastDeadline } from "./with-broadcast-deadline";
import { deliverInOrder } from "./deliver-in-order";
import { workspaceIsActive } from "../workspace/archive/active-workspace-sql";
import { syncWorkspaceAccess } from "./workspace-access";
import { workspaceRevocationIsCurrent } from "./workspace-revocation-is-current";
import { createRevocationDelivery } from "./revocation-delivery";
import { listWorkspaceRecipientIds } from "./list-workspace-recipient-ids";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { WSContext } from "hono/ws";
import db from "../database";
import {
  apikeyTable,
  projectTable,
  sessionTable,
  userTable,
  workspaceUserTable,
} from "../database/schema";
import { subscribeToEvent } from "../events";
import { trackEventWork } from "../events/pending";
import { findInaccessibleProjectIds } from "../project-access/find-inaccessible-project-ids";
import { filterUsersWithProjectAccess } from "../project-access/filter-users-with-project-access";
import { listWorkspaceProjectIds } from "../project-access/list-workspace-project-ids";
import {
  hasInstanceAdminRole,
  instanceAdminRoleSql,
} from "../utils/instance-admin-role";
import { isRedisConfigured } from "../redis";
import {
  getRelationTaskProject,
  getSubtaskChildren,
  getSubtaskChildProjects,
  getSubtaskParentProjects,
} from "../task/get-subtask-parent-projects";
import type {
  BroadcastAdapter,
  BroadcastMessage,
  ProjectBroadcastMessage,
  UserBroadcast,
  UserBroadcastMessage,
} from "./broadcast-adapter";
import { InMemoryBroadcastAdapter } from "./in-memory-broadcast-adapter";
import { RedisBroadcastAdapter } from "./redis-broadcast-adapter";
import type { PermissionMap } from "../utils/role-permissions";
import { PROJECT_LIST_READ_PERMISSIONS } from "./project-read-permissions";
import { getProjectReadAccess } from "./project-read-access";

const INSTANCE_ID = randomUUID();
let revocationDelivery: ReturnType<typeof createRevocationDelivery> | undefined;
let receivedRevocations:
  | ReturnType<typeof createRevocationDelivery>
  | undefined;

type ProjectConnection = {
  ws: WSContext;
  userId: string;
  initiatorId: string;
  workspaceId: string;
  sessionId: string | null;
  apiKeyId?: string;
};

type UserConnection = {
  ws: WSContext;
  sessionId: string | null;
  apiKeyId?: string;
};

// Only sockets of an ended session get this code, so the web rechecks its cookie.
export const SESSION_ENDED_CLOSE_CODE = 4001;

/**
 * User-scoped connections: tracks WebSocket connections keyed by userId.
 * Used for delivering user-targeted events like NOTIFICATION_CREATED.
 */
const userConnections = new Map<string, Set<UserConnection>>();

export function addUserConnection(
  userId: string,
  ws: WSContext,
  sessionId: string | null = null,
  apiKeyId?: string,
) {
  if (!userConnections.has(userId)) {
    userConnections.set(userId, new Set());
  }
  const conn: UserConnection = {
    ws,
    sessionId,
    ...(apiKeyId ? { apiKeyId } : {}),
  };
  userConnections.get(userId)?.add(conn);
  return conn;
}

export function removeUserConnection(userId: string, conn: UserConnection) {
  const connections = userConnections.get(userId);
  if (connections) {
    connections.delete(conn);
    if (connections.size === 0) {
      userConnections.delete(userId);
    }
  }
}

export function broadcastToUser(userId: string, message: UserBroadcastMessage) {
  deliverToLocalUserConnections(userId, message);

  if (!adapter) {
    return;
  }

  void trackEventWork(
    adapter.publishToUser({ userId, message, origin: INSTANCE_ID }),
  ).catch((err) => {
    console.error("Failed to publish a user broadcast:", err);
  });
}

type Credential = { sessionId: string | null; apiKeyId?: string };

function closeLocalCredentialConnections(
  userId: string,
  ended: (conn: Credential) => boolean,
  code: number,
  reason: string,
) {
  for (const [projectId, connections] of projectConnections)
    for (const conn of [...connections]) {
      if (conn.userId !== userId || !ended(conn)) continue;
      removeConnection(projectId, conn);
      try {
        conn.ws.close(code, reason);
      } catch {
        /* Already closed. */
      }
    }
  for (const conn of [...(userConnections.get(userId) ?? [])]) {
    if (!ended(conn)) continue;
    removeUserConnection(userId, conn);
    try {
      conn.ws.close(code, reason);
    } catch {
      /* Already closed. */
    }
  }
}

function closeLocalSessionConnections(
  userId: string,
  sessionIds: ReadonlySet<string>,
) {
  closeLocalCredentialConnections(
    userId,
    ({ sessionId }) => sessionId !== null && sessionIds.has(sessionId),
    SESSION_ENDED_CLOSE_CODE,
    "Session ended",
  );
}

function closeLocalApiKeyConnections(
  userId: string,
  apiKeyIds: ReadonlySet<string>,
) {
  closeLocalCredentialConnections(
    userId,
    ({ apiKeyId }) => apiKeyId !== undefined && apiKeyIds.has(apiKeyId),
    1008,
    "API key revoked",
  );
}

const stringIds = (ids: unknown) =>
  Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string")
    : [];

function deliverToLocalUserConnections(
  userId: string,
  message: UserBroadcastMessage,
) {
  if (message.type === "SESSIONS_ENDED") {
    closeLocalSessionConnections(
      userId,
      new Set(stringIds(message.sessionIds)),
    );
    return;
  }
  if (message.type === "API_KEYS_REVOKED") {
    closeLocalApiKeyConnections(userId, new Set(stringIds(message.apiKeyIds)));
    return;
  }
  if (
    message.type === "WORKSPACE_ACCESS_REVOKED" &&
    typeof message.workspaceId === "string"
  ) {
    revokeLocalWorkspaceConnections(
      userId,
      message.workspaceId,
      message.reason === "archived" ? "Workspace archived" : undefined,
    );
  }
  if (
    message.type === "PROJECT_ACCESS_CHANGED" &&
    typeof message.workspaceId === "string"
  ) {
    void revokeLocalProjectConnections(userId, message.workspaceId);
  }
  const allAccessRevoked = message.type === "USER_ACCESS_REVOKED";
  if (allAccessRevoked) {
    for (const [projectId, connections] of projectConnections)
      for (const conn of [...connections]) {
        if (conn.userId !== userId) continue;
        removeConnection(projectId, conn);
        try {
          conn.ws.close(1008, "User access revoked");
        } catch {
          /* Already closed. */
        }
      }
  }
  const connections = userConnections.get(userId);
  if (!connections) return;

  const payload = JSON.stringify(message);
  for (const conn of connections) {
    try {
      conn.ws.send(payload);
    } catch {
      connections.delete(conn);
    }
    if (allAccessRevoked) {
      connections.delete(conn);
      try {
        conn.ws.close(1008, "User access revoked");
      } catch {
        /* Already closed. */
      }
    }
  }
  if (connections.size === 0) {
    userConnections.delete(userId);
  }
}

/**
 * Local connections: each instance tracks only its own WebSocket connections.
 */
const projectConnections = new Map<string, Set<ProjectConnection>>();

/**
 * Batching queues and timers local per-instance.
 * They accumulate messages before flushing to the broadcast adapter.
 */
const projectBroadcastQueues = new Map<
  string,
  Map<string, { message: ProjectBroadcastMessage; excludeInitiatorId?: string }>
>();
const projectBroadcastTimeouts = new Map<
  string,
  ReturnType<typeof setTimeout>
>();

let adapter: BroadcastAdapter | null = null;

/** Open sockets on this API instance, for the admin system page. */
export function getLocalRealtimeStats() {
  const users = new Set<string>();
  let connections = 0;
  for (const [userId, sockets] of userConnections) {
    if (sockets.size === 0) continue;
    users.add(userId);
    connections += sockets.size;
  }
  for (const sockets of projectConnections.values()) {
    for (const socket of sockets) {
      users.add(socket.userId);
      connections += 1;
    }
  }
  return {
    adapter:
      adapter === null
        ? null
        : adapter instanceof RedisBroadcastAdapter
          ? ("redis" as const)
          : ("in-memory" as const),
    connections,
    connectedUsers: users.size,
  };
}

// --- Subscribe to incoming broadcasts and deliver to local connections ---
export async function initializeWebSocketAdapter() {
  if (adapter) return;

  const nextAdapter = isRedisConfigured()
    ? new RedisBroadcastAdapter()
    : new InMemoryBroadcastAdapter();

  const retryReceived = createRevocationDelivery({
    async publishToUser(msg) {
      if (
        !(await workspaceRevocationIsCurrent(
          msg.userId,
          msg.message.workspaceId as string,
          msg.message.reason,
        ))
      )
        return;
      if (receivedRevocations !== retryReceived) return;
      deliverToLocalUserConnections(msg.userId, msg.message);
    },
  });
  receivedRevocations = retryReceived;
  try {
    await nextAdapter.subscribe(deliverToLocalConnections);
    await nextAdapter.subscribeToUser(
      async (msg: UserBroadcast) => {
        if (msg.origin === INSTANCE_ID) {
          return;
        }
        if (
          msg.message.type === "WORKSPACE_ACCESS_REVOKED" &&
          typeof msg.message.workspaceId === "string" &&
          (!msg.message.force || msg.message.reason === "archived")
        ) {
          try {
            // Queued revocations may arrive after access has been restored.
            if (
              !(await workspaceRevocationIsCurrent(
                msg.userId,
                msg.message.workspaceId,
                msg.message.reason,
              ))
            )
              return;
          } catch (error) {
            console.error(
              "Failed to verify received workspace revocation:",
              error,
            );
            await retryReceived.send(msg);
            return;
          }
        }
        deliverToLocalUserConnections(msg.userId, msg.message);
      },
      async () => {
        const recovery = adapter?.recovery;
        const affected = new Map(
          [...projectConnections].map(([id, sockets]) => [id, [...sockets]]),
        );
        await Promise.all([recheckLocalSessions(), recheckLocalApiKeys()]);
        await Promise.all([
          ...[...userConnections].flatMap(([userId, connections]) =>
            [...connections].map(({ ws }) => syncWorkspaceAccess(userId, ws)),
          ),
          recheckLocalProjectAccess(),
        ]);
        // Redis doesn't replay missed edits. Only the sockets that lived
        // through this gap need a refresh, including on quiet projects.
        if (recovery) {
          void trackEventWork(
            recovery.then(() => refreshRecoveredProjects(affected, recovery)),
          ).catch((error) =>
            console.error("Failed to refresh project sockets:", error),
          );
        }
      },
    );
  } catch (err) {
    retryReceived.stop();
    receivedRevocations = undefined;
    await nextAdapter.shutdown().catch(() => {});
    throw err;
  }

  adapter = nextAdapter;
  revocationDelivery = createRevocationDelivery(nextAdapter);
  console.log(`📡 WebSockets Initialized using: "${adapter.constructor.name}"`);
}

export async function shutdownWebSocketAdapter() {
  revocationDelivery?.stop();
  revocationDelivery = undefined;
  receivedRevocations?.stop();
  receivedRevocations = undefined;
  const pendingQueues = [...projectBroadcastQueues.entries()];

  for (const timeout of projectBroadcastTimeouts.values()) {
    clearTimeout(timeout);
  }
  projectBroadcastTimeouts.clear();
  projectBroadcastQueues.clear();

  const currentAdapter = adapter;
  if (currentAdapter) {
    await Promise.allSettled(
      pendingQueues.flatMap(([projectId, queue]) => {
        // Match the timed flush. Independent access checks can finish out of
        // order and deliver an older reorder after a newer one.
        const authorizationBatch = randomUUID();
        return [...queue.values()].map(({ message, excludeInitiatorId }) =>
          currentAdapter.publish({
            projectId,
            message,
            excludeInitiatorId,
            authorizationBatch,
          }),
        );
      }),
    );
  }

  await currentAdapter?.shutdown();
  adapter = null;
}

function closeLocalProjectConnections(projectId: string) {
  const timeout = projectBroadcastTimeouts.get(projectId);
  if (timeout) clearTimeout(timeout);
  projectBroadcastTimeouts.delete(projectId);
  projectBroadcastQueues.delete(projectId);
  const connections = projectConnections.get(projectId);
  projectConnections.delete(projectId);
  for (const conn of connections ?? []) {
    try {
      conn.ws.send(JSON.stringify({ type: "PROJECT_MOVED", projectId }));
    } catch {
      /* The socket may already be closed. */
    }
    try {
      conn.ws.close(1008, "Project workspace changed");
    } catch {
      /* Already closed. */
    }
  }
}

export async function closeProjectConnections(projectId: string) {
  closeLocalProjectConnections(projectId);
  try {
    await adapter?.publish({
      projectId,
      message: { type: "PROJECT_MOVED", projectId },
    });
  } catch (error) {
    // Delivery also checks the workspace, so missed Redis notifications cannot
    // leave old connections receiving future project updates.
    console.error("Failed to publish project move:", error);
  }
}

function revokeLocalWorkspaceConnections(
  userId: string,
  workspaceId: string,
  reason = "Workspace access revoked",
) {
  for (const [projectId, connections] of projectConnections) {
    for (const conn of [...connections]) {
      if (conn.userId !== userId || conn.workspaceId !== workspaceId) continue;
      removeConnection(projectId, conn);
      try {
        conn.ws.close(1008, reason);
      } catch {
        /* Already closed. */
      }
    }
  }
}

async function revokeLocalProjectConnections(
  userId: string,
  workspaceId?: string,
) {
  const revokedWorkspaceIds = new Set<string>();
  const owned = [...projectConnections].flatMap(([projectId, connections]) =>
    [...connections]
      .filter(
        (conn) =>
          conn.userId === userId &&
          (workspaceId === undefined || conn.workspaceId === workspaceId),
      )
      .map((conn) => ({ projectId, conn })),
  );
  if (owned.length === 0) return revokedWorkspaceIds;
  let denied: Set<string>;
  try {
    denied = new Set(
      await findInaccessibleProjectIds(
        userId,
        owned.map(({ projectId }) => projectId),
      ),
    );
  } catch (error) {
    console.error("Failed to verify project access:", error);
    return revokedWorkspaceIds;
  }
  for (const { projectId, conn } of owned) {
    if (!denied.has(projectId)) continue;
    if (!projectConnections.get(projectId)?.has(conn)) continue;
    removeConnection(projectId, conn);
    revokedWorkspaceIds.add(conn.workspaceId);
    try {
      conn.ws.close(1008, "Project access revoked");
    } catch {}
  }
  return revokedWorkspaceIds;
}

async function recheckLocalProjectAccess() {
  const userIds = new Set(
    [...projectConnections.values()].flatMap((connections) =>
      [...connections].map((conn) => conn.userId),
    ),
  );
  await Promise.all(
    [...userIds].map(async (userId) => {
      for (const workspaceId of await revokeLocalProjectConnections(userId)) {
        const payload = JSON.stringify({
          type: "PROJECT_ACCESS_CHANGED",
          workspaceId,
        });
        for (const { ws } of userConnections.get(userId) ?? []) {
          try {
            ws.send(payload);
          } catch {}
        }
      }
    }),
  );
}

async function recheckLocalSessions() {
  const sessionsByUser = new Map<string, Set<string>>();
  const note = (userId: string, sessionId: string | null) => {
    if (sessionId === null) return;
    const sessionIds = sessionsByUser.get(userId) ?? new Set<string>();
    sessionsByUser.set(userId, sessionIds.add(sessionId));
  };
  for (const [userId, connections] of userConnections)
    for (const conn of connections) note(userId, conn.sessionId);
  for (const connections of projectConnections.values())
    for (const conn of connections) note(conn.userId, conn.sessionId);
  const ids = [...sessionsByUser.values()].flatMap((sessionIds) => [
    ...sessionIds,
  ]);
  if (ids.length === 0) return;
  const rows = await db
    .select({ id: sessionTable.id })
    .from(sessionTable)
    .where(inArray(sessionTable.id, ids));
  const existing = new Set(rows.map((row) => row.id));
  for (const [userId, sessionIds] of sessionsByUser) {
    const ended = new Set([...sessionIds].filter((id) => !existing.has(id)));
    if (ended.size > 0) closeLocalSessionConnections(userId, ended);
  }
}

// Redis may have dropped a key revocation while this instance was disconnected.
async function recheckLocalApiKeys() {
  const keysByUser = new Map<string, Set<string>>();
  const note = (userId: string, apiKeyId?: string) => {
    if (!apiKeyId) return;
    keysByUser.set(userId, (keysByUser.get(userId) ?? new Set()).add(apiKeyId));
  };
  for (const [userId, connections] of userConnections)
    for (const conn of connections) note(userId, conn.apiKeyId);
  for (const connections of projectConnections.values())
    for (const conn of connections) note(conn.userId, conn.apiKeyId);
  const ids = [...keysByUser.values()].flatMap((keyIds) => [...keyIds]);
  if (ids.length === 0) return;
  const rows = await db
    .select({ id: apikeyTable.id })
    .from(apikeyTable)
    .where(inArray(apikeyTable.id, ids));
  const existing = new Set(rows.map((row) => row.id));
  for (const [userId, keyIds] of keysByUser) {
    const revoked = new Set([...keyIds].filter((id) => !existing.has(id)));
    if (revoked.size > 0) closeLocalApiKeyConnections(userId, revoked);
  }
}

export async function revokeUserConnections(userId: string) {
  const message = { type: "USER_ACCESS_REVOKED" };
  deliverToLocalUserConnections(userId, message);
  await revocationDelivery?.send({ userId, message, origin: INSTANCE_ID });
}

export async function revokeSessionConnections(
  userId: string,
  sessionIds: string[],
) {
  if (sessionIds.length === 0) return;
  const message = { type: "SESSIONS_ENDED", sessionIds };
  deliverToLocalUserConnections(userId, message);
  await revocationDelivery?.send({ userId, message, origin: INSTANCE_ID });
}

/** Close sockets opened with deleted API keys, on every API instance. */
export async function revokeApiKeyConnections(
  userId: string,
  apiKeyIds: string[],
) {
  if (apiKeyIds.length === 0) return;
  const message = { type: "API_KEYS_REVOKED", apiKeyIds };
  deliverToLocalUserConnections(userId, message);
  await revocationDelivery?.send({ userId, message, origin: INSTANCE_ID });
}

export async function revokeWorkspaceConnections(
  userId: string,
  workspaceId: string,
  options: {
    force?: boolean;
    role?: string | null;
    /** Tells clients why, so they can explain it instead of redirecting. */
    reason?: "archived";
  } = {},
) {
  if (
    options.reason === "archived" &&
    !(await workspaceRevocationIsCurrent(userId, workspaceId, options.reason))
  )
    return;
  if (!options.force) {
    try {
      const [user] =
        "role" in options
          ? [{ role: options.role }]
          : await db
              .select({ userId: userTable.id, role: userTable.role })
              .from(userTable)
              .where(eq(userTable.id, userId));
      if (hasInstanceAdminRole(user?.role)) return;
    } catch (error) {
      console.error("Failed to read role after membership removal:", error);
    }
  }
  const reason = options.reason ? { reason: options.reason } : {};
  deliverToLocalUserConnections(userId, {
    type: "WORKSPACE_ACCESS_REVOKED",
    workspaceId,
    ...reason,
  });
  await revocationDelivery?.send(
    {
      userId,
      message: {
        type: "WORKSPACE_ACCESS_REVOKED",
        workspaceId,
        ...reason,
        ...(options.force ? { force: true } : {}),
      },
      origin: INSTANCE_ID,
    },
    options.reason === "archived"
      ? () => workspaceRevocationIsCurrent(userId, workspaceId, options.reason)
      : options.force
        ? undefined
        : async () => {
            const [[user], members] = await Promise.all([
              db
                .select({ role: userTable.role })
                .from(userTable)
                .where(eq(userTable.id, userId)),
              db
                .select({ userId: workspaceUserTable.userId })
                .from(workspaceUserTable)
                .where(
                  and(
                    eq(workspaceUserTable.userId, userId),
                    eq(workspaceUserTable.workspaceId, workspaceId),
                  ),
                ),
            ]);
            return !hasInstanceAdminRole(user?.role) && members.length === 0;
          },
  );
}

async function readBroadcastAccess(
  projectId: string,
  recipients: Array<{ userId: string; apiKeyId?: string }>,
  permissionsRequired?: PermissionMap,
) {
  // Wait within the broadcast deadline. A second interruption can supersede
  // a check in progress, and a failed subscription cannot authorize delivery.
  let recovery: Promise<void> | undefined;
  while (adapter?.recovery && adapter.recovery !== recovery) {
    recovery = adapter.recovery;
    try {
      await recovery;
    } catch {
      if (adapter?.recovery === recovery) return null;
    }
  }
  const userIds = [...new Set(recipients.map((conn) => conn.userId))];
  let workspaceId: string | null;
  let archived: boolean;
  try {
    const [project] = await db
      .select({
        workspaceId: projectTable.workspaceId,
        archived: sql<boolean>`not ${workspaceIsActive(projectTable.workspaceId)}`,
      })
      .from(projectTable)
      .where(eq(projectTable.id, projectId))
      .limit(1);
    workspaceId = project?.workspaceId ?? null;
    archived = !!project?.archived;
  } catch (error) {
    console.error("Failed to validate project broadcast access:", error);
    return null;
  }
  let members = new Set<string>();
  let restricted = new Set<string>();
  let readers = new Set<string>();
  let apiKeys = new Map<string, string>();
  // An archived workspace has no readers: leaving `members` empty closes
  // any socket a missed revocation left open.
  if (workspaceId && !archived) {
    try {
      const [rows, permitted] = await Promise.all([
        db
          .select({
            userId: workspaceUserTable.userId,
            role: workspaceUserTable.role,
          })
          .from(workspaceUserTable)
          .where(
            and(
              eq(workspaceUserTable.workspaceId, workspaceId),
              inArray(workspaceUserTable.userId, userIds),
            ),
          ),
        filterUsersWithProjectAccess(userIds, projectId),
      ]);
      members = new Set(rows.map((row) => row.userId));
      restricted = new Set(userIds.filter((userId) => !permitted.has(userId)));
      ({ readers, apiKeys } = await getProjectReadAccess(
        workspaceId,
        recipients,
        rows,
        permissionsRequired,
      ));
      const nonmembers = userIds.filter((userId) => !members.has(userId));
      if (nonmembers.length > 0) {
        const admins = await db
          .select({ userId: userTable.id, role: userTable.role })
          .from(userTable)
          .where(
            and(
              inArray(userTable.id, nonmembers),
              instanceAdminRoleSql(userTable.role),
            ),
          );
        for (const admin of admins) members.add(admin.userId);
      }
    } catch (error) {
      console.error("Failed to validate broadcast membership:", error);
      return null;
    }
  }
  return {
    workspaceId,
    archived,
    members,
    restricted,
    readers,
    apiKeys,
    recovery,
  };
}

// Only identical recipients in the same flush may share access. A move,
// reconnect or new flush must also perform a fresh workspace lookup.
const accessChecks = new WeakMap<
  Set<ProjectConnection>,
  Map<string, ReturnType<typeof readBroadcastAccess>>
>();

function reconnectProjectSockets(
  projectId: string,
  recipients: ProjectConnection[],
  reason: string,
) {
  for (const conn of recipients) {
    if (!projectConnections.get(projectId)?.has(conn)) continue;
    removeConnection(projectId, conn);
    try {
      conn.ws.close(1011, reason);
    } catch {
      /* Already closed. */
    }
  }
}

function currentBroadcastAccess(
  projectId: string,
  connections: Set<ProjectConnection>,
  recipients: ProjectConnection[],
  batch: string,
) {
  let checks = accessChecks.get(connections);
  if (!checks) {
    checks = new Map();
    accessChecks.set(connections, checks);
  }
  const existing = checks.get(batch);
  if (existing) return existing;
  // A stalled lookup must not pin subsequent updates. Reconnect only the
  // affected sockets so they fetch a fresh board instead of skipping a delta.
  const pending = withBroadcastDeadline(
    readBroadcastAccess(projectId, recipients),
    () =>
      reconnectProjectSockets(
        projectId,
        recipients,
        "Broadcast access check timed out",
      ),
  ).finally(() => {
    checks.delete(batch);
  });
  checks.set(batch, pending);
  return pending;
}

function allowedRecipients(
  projectId: string,
  recipients: ProjectConnection[],
  access: Awaited<ReturnType<typeof readBroadcastAccess>>,
  excludeInitiatorId?: string,
) {
  if (!access || access.recovery !== adapter?.recovery) return [];
  const { workspaceId, archived, members, restricted, readers, apiKeys } =
    access;
  const allowed: ProjectConnection[] = [];
  for (const conn of recipients) {
    // A move may have closed these connections while the lookup was in flight.
    if (!projectConnections.get(projectId)?.has(conn)) continue;
    const revoked =
      conn.workspaceId !== workspaceId
        ? "Project workspace changed"
        : archived
          ? "Workspace archived"
          : !members.has(conn.userId)
            ? "Workspace access revoked"
            : restricted.has(conn.userId)
              ? "Project access revoked"
              : !readers.has(conn.userId) ||
                  (conn.apiKeyId && apiKeys.get(conn.apiKeyId) !== conn.userId)
                ? "Read permission revoked"
                : null;
    if (revoked) {
      removeConnection(projectId, conn);
      try {
        conn.ws.close(1008, revoked);
      } catch {
        /* Already closed. */
      }
      continue;
    }
    if (!excludeInitiatorId || conn.initiatorId !== excludeInitiatorId)
      allowed.push(conn);
  }
  return allowed;
}

async function refreshRecoveredProjects(
  affected: Map<string, ProjectConnection[]>,
  recovery: Promise<void>,
) {
  // Limit how many clients start paginating their boards at the same time.
  const batchSize = 16;
  let remaining = batchSize;
  for (const [projectId, sockets] of affected) {
    for (let i = 0; i < sockets.length;) {
      if (!remaining) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        remaining = batchSize;
      }
      if (adapter?.recovery !== recovery) return;
      const recipients = sockets.slice(i, i + remaining);
      i += recipients.length;
      remaining -= recipients.length;
      await deliverToLocalConnections(
        {
          projectId,
          message: { type: "PROJECT_UPDATED", projectId, resync: true },
        },
        recipients,
      );
    }
  }
}

async function refreshWorkspaceProjects(
  projectId: string,
  workspaceId: string,
) {
  const recipients = [...userConnections].flatMap(([userId, connections]) =>
    [...connections].map((conn) => ({ userId, conn, apiKeyId: conn.apiKeyId })),
  );
  if (recipients.length === 0) return;

  // Only a refresh hint is lost on timeout. Never close unrelated user sockets.
  const access = await withBroadcastDeadline(
    readBroadcastAccess(projectId, recipients, PROJECT_LIST_READ_PERMISSIONS),
  );
  if (
    !access ||
    access.recovery !== adapter?.recovery ||
    access.archived ||
    access.workspaceId !== workspaceId
  )
    return;

  const payload = JSON.stringify({
    type: "WORKSPACE_PROJECTS_CHANGED",
    workspaceId,
  });
  for (const { userId, conn, apiKeyId } of recipients) {
    if (
      !access.members.has(userId) ||
      access.restricted.has(userId) ||
      !access.readers.has(userId) ||
      (apiKeyId && access.apiKeys.get(apiKeyId) !== userId) ||
      !userConnections.get(userId)?.has(conn)
    )
      continue;
    try {
      conn.ws.send(payload);
    } catch {
      removeUserConnection(userId, conn);
    }
  }
}

async function deliverToLocalConnections(
  {
    projectId,
    message,
    excludeInitiatorId,
    authorizationBatch = randomUUID(),
  }: BroadcastMessage,
  recovering?: ProjectConnection[],
) {
  if (message.type === "WORKSPACE_PROJECTS_CHANGED") {
    return refreshWorkspaceProjects(projectId, message.workspaceId);
  }
  if (message.type === "PROJECT_MOVED") {
    closeLocalProjectConnections(projectId);
    return;
  }
  const connections = projectConnections.get(projectId);
  if (!connections) return;
  const started = adapter?.recovery;
  const recipients = recovering
    ? recovering.filter((conn) => connections.has(conn))
    : [...connections];
  if (!recipients.length) return;
  const ready = currentBroadcastAccess(
    projectId,
    connections,
    recipients,
    authorizationBatch,
  ).then((access) => {
    if (recovering && !access && started === adapter?.recovery)
      reconnectProjectSockets(
        projectId,
        recipients,
        "Broadcast access check failed",
      );
    return {
      allowed: allowedRecipients(
        projectId,
        recipients,
        access,
        excludeInitiatorId,
      ),
      recovery: access?.recovery,
    };
  });

  return deliverInOrder(connections, ready, ({ allowed, recovery }) => {
    // A newer recovery replaces stale in-flight snapshots with a full refresh.
    if (!allowed.length || adapter?.recovery !== recovery) return;
    if (recovering && started !== recovery) return;
    // Only the API serving this socket can promise a refresh after a Redis gap.
    // A publisher may be newer than the subscriber during a rolling upgrade.
    const payload = JSON.stringify(
      message.type === "COMMENT_UPDATED" ||
        message.type === "TASK_CUSTOM_FIELD_UPDATED"
        ? { ...message, projectResync: true }
        : message,
    );
    for (const conn of allowed) {
      // Membership or the whole project may have changed while waiting.
      if (!projectConnections.get(projectId)?.has(conn)) continue;
      try {
        conn.ws.send(payload);
      } catch {
        removeConnection(projectId, conn);
      }
    }
  });
}

export function addConnection(
  projectId: string,
  ws: WSContext,
  userId: string,
  initiatorId: string,
  workspaceId: string,
  apiKeyId?: string,
  sessionId: string | null = null,
) {
  let connections = projectConnections.get(projectId);
  if (!connections) {
    connections = new Set();
    projectConnections.set(projectId, connections);
  }
  const conn: ProjectConnection = {
    ws,
    userId,
    initiatorId,
    workspaceId,
    sessionId,
    ...(apiKeyId ? { apiKeyId } : {}),
  };
  accessChecks.delete(connections);
  connections.add(conn);
  return conn;
}

export function removeConnection(projectId: string, conn: ProjectConnection) {
  const connections = projectConnections.get(projectId);
  if (connections?.delete(conn)) {
    accessChecks.delete(connections);
    if (connections.size === 0) {
      projectConnections.delete(projectId);
    }
  }
}

export function broadcastToProject(
  projectId: string,
  message: ProjectBroadcastMessage,
  excludeInitiatorId?: string,
) {
  if (!adapter) {
    console.warn("broadcastToProject called before adapter initialization");
    return;
  }

  if (!projectBroadcastQueues.has(projectId)) {
    projectBroadcastQueues.set(projectId, new Map());
  }

  // A scoped status change must never replace a full refresh or its recipients.
  const messageKey = [
    message.type,
    message.type === "TASKS_REORDERED" ? randomUUID() : "",
    message.statusTaskId ?? message.taskId,
    message.sourceTaskId,
    message.targetTaskId,
    message.parentIndicatorOnly ? "parent-indicator" : "",
    message.statusChangeId ? "status" : "",
  ].join(":");
  const previous = projectBroadcastQueues.get(projectId)?.get(messageKey);
  projectBroadcastQueues.get(projectId)?.set(messageKey, {
    message: {
      ...message,
      ...(previous?.message.linksChanged ? { linksChanged: true } : {}),
      ...(previous?.message.taskTitleChanged ? { taskTitleChanged: true } : {}),
    },
    excludeInitiatorId,
  });

  if (projectBroadcastTimeouts.has(projectId)) {
    return;
  }

  const timeout = setTimeout(() => {
    projectBroadcastTimeouts.delete(projectId);
    const queue = projectBroadcastQueues.get(projectId);
    projectBroadcastQueues.delete(projectId);

    if (!queue || !adapter) return;

    // Only this captured flush may share its authorization snapshot.
    const authorizationBatch = randomUUID();
    // Publish each queued message through the adapter
    for (const { message: msg, excludeInitiatorId: exId } of queue.values()) {
      void trackEventWork(
        adapter.publish({
          projectId,
          message: msg,
          excludeInitiatorId: exId,
          authorizationBatch,
        }),
      ).catch((err) => {
        console.error(
          `Failed to publish broadcast for project ${projectId}:`,
          err,
        );
      });
    }
  }, 100);

  projectBroadcastTimeouts.set(projectId, timeout);
}

async function publishRequiredProjectBroadcast(
  message: ProjectBroadcastMessage,
  excludeInitiatorId?: string,
) {
  if (!adapter) throw new Error("WebSocket broadcast adapter is unavailable");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("WebSocket broadcast handoff timed out")),
      5_000,
    );
  });
  try {
    await Promise.race([
      adapter.publish({
        projectId: message.projectId,
        message,
        excludeInitiatorId,
      }),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

type TaskEvent = {
  titleChanged?: boolean;
  statusChangeId?: string;
  skipSubtaskParentRefresh?: boolean;
  id: string | undefined;
  projectId: string;
  userId: string;
  initiatorId?: string;
  taskId: string;
  sourceTaskId: string | undefined;
  targetTaskId: string | undefined;
};

// Include the initiating window: its local mutation refreshes the child project,
// while it may be displaying a different parent board. Never send child data.
function refreshParentBoards(
  projects: { projectId: string }[],
  currentProjectId = "",
) {
  for (const { projectId } of projects) {
    if (projectId === currentProjectId) continue;
    broadcastToProject(projectId, {
      type: "TASK_RELATION_UPDATED",
      projectId,
      taskId: "",
    });
  }
}

function refreshChildIndicators(children: { id: string; projectId: string }[]) {
  for (const child of children) {
    broadcastToProject(child.projectId, {
      type: "TASK_UPDATED",
      projectId: child.projectId,
      taskId: child.id,
      parentIndicatorOnly: true,
    });
  }
}

subscribeToEvent<{ children: { id: string; projectId: string }[] }>(
  "subtask-children.refresh",
  async ({ children }) => {
    refreshChildIndicators(children);
  },
);

subscribeToEvent<{ projects: { projectId: string }[] }>(
  "subtask-parents.refresh",
  async ({ projects }) => {
    refreshParentBoards(projects);
  },
);

subscribeToEvent<{
  projectId: string;
  taskId: string;
  userId: string;
  initiatorId?: string;
}>(
  "task.custom_field_changed",
  async ({ projectId, taskId, userId, initiatorId }) => {
    if (!projectId || !taskId) return;
    // An API client without a window ID can share an account with a viewer.
    broadcastToProject(
      projectId,
      { type: "TASK_CUSTOM_FIELD_UPDATED", projectId, taskId },
      initiatorId === userId ? undefined : initiatorId,
    );
  },
);

const taskUpdateEvents = [
  "task.created",
  "task.updated",
  "task.deleted",
  "task.status_changed",
  "task.priority_changed",
  "task.unassigned",
  "task.assignee_changed",
  "task.due_date_changed",
  "task.title_changed",
  "task.description_changed",
  "task.label_assigned",
  "task.label_unassigned",
  "task.label_created",
  "task.labels_updated",
  "task.label_deleted",
  "task-relation.created",
  "task-relation.deleted",
  "comment.created",
  "comment.deleted",
  "comment.updated",
];

subscribeToEvent<{
  taskId: string;
  userId: string;
  initiatorId?: string;
  type: string;
  content: string;
  fromProjectId: string;
  fromProjectName: string;
  toProjectId: string;
  toProjectName: string;
  oldStatus: string;
  newStatus: string;
}>("task.moved", async (data) => {
  const { fromProjectId, initiatorId, toProjectId, taskId } = data;

  broadcastToProject(
    toProjectId,
    { type: "TASK_MOVED", projectId: toProjectId, taskId },
    initiatorId,
  );
  broadcastToProject(
    fromProjectId,
    { type: "TASK_MOVED", projectId: fromProjectId, taskId },
    initiatorId,
  );
  refreshParentBoards(await getSubtaskParentProjects([taskId]), toProjectId);
  refreshParentBoards(await getSubtaskChildProjects(taskId));
});

subscribeToEvent<{
  projectId: string;
  userId: string;
  initiatorId?: string;
  taskId?: string;
  statusChangeId?: string;
}>("task-relation.refresh", async (data) => {
  const { projectId, initiatorId } = data;
  if (!projectId) return;

  broadcastToProject(
    projectId,
    {
      type: "TASK_RELATION_UPDATED",
      projectId,
      // Mobile refreshes open parents only when this relation hint has no task filter.
      taskId: "",
      ...(data.statusChangeId &&
        data.taskId && {
          statusTaskId: data.taskId,
          statusChangeId: data.statusChangeId,
        }),
    },
    initiatorId,
  );
});

// Project-scoped rather than per task: a project move can unassign every task
// in the project at once, so clients refetch the board once instead of
// receiving one message per task.
subscribeToEvent<{
  projectId: string;
  userId: string;
  initiatorId?: string;
}>("task.bulk_unassigned", async (data) => {
  const { projectId, initiatorId } = data;
  if (!projectId) return;

  broadcastToProject(
    projectId,
    { type: "TASK_UPDATED", projectId, taskId: "" },
    initiatorId,
  );
});

subscribeToEvent<{ notificationId: string; userId: string }>(
  "notification.created",
  async (data) => {
    if (data.userId) {
      broadcastToUser(data.userId, { type: "NOTIFICATION_CREATED" });
    }
  },
);

// The workspace catalog is shared, but its assignments can be private.
subscribeToEvent<{ workspaceId: string }>(
  "workspace.labels_updated",
  async ({ workspaceId }) => {
    for (const userId of await listWorkspaceRecipientIds(workspaceId))
      broadcastToUser(userId, {
        type: "WORKSPACE_LABELS_UPDATED",
        workspaceId,
      });
  },
);

subscribeToEvent<{ workspaceId: string; pluginId: string; enabled: boolean }>(
  "workspace_plugin.updated",
  async ({ workspaceId, pluginId, enabled }) => {
    if (!workspaceId || !pluginId) return;
    const message = {
      type: "WORKSPACE_PLUGIN_UPDATED",
      workspaceId,
      pluginId,
      enabled: enabled === true,
    };
    for (const userId of await listWorkspaceRecipientIds(workspaceId))
      broadcastToUser(userId, message);
  },
);

subscribeToEvent<{ projectId: string; workspaceId: string }>(
  "project.archive_changed",
  async ({ projectId, workspaceId }) => {
    broadcastToProject(projectId, {
      type: "WORKSPACE_PROJECTS_CHANGED",
      projectId,
      workspaceId,
    });
  },
);

async function broadcastProjectMembersUpdated(
  workspaceId: string,
  projectIds?: string[],
) {
  for (const projectId of projectIds ??
    (await listWorkspaceProjectIds(workspaceId)))
    broadcastToProject(projectId, {
      type: "PROJECT_MEMBERS_UPDATED",
      projectId,
    });
}

subscribeToEvent<{
  workspaceId: string;
  userId: string;
  projectIds?: string[];
}>("project_access.updated", async ({ workspaceId, userId, projectIds }) => {
  if (!workspaceId || !userId) return;
  const message = { type: "PROJECT_ACCESS_CHANGED", workspaceId };
  deliverToLocalUserConnections(userId, message);
  await revocationDelivery?.send({ userId, message, origin: INSTANCE_ID });
  await broadcastProjectMembersUpdated(workspaceId, projectIds);
});

subscribeToEvent<{ workspaceId: string; projectIds?: string[] }>(
  "project_members.updated",
  async ({ workspaceId, projectIds }) => {
    if (!workspaceId) return;
    await broadcastProjectMembersUpdated(workspaceId, projectIds);
  },
);

subscribeToEvent<{
  projectId: string;
  initiatorId?: string;
  linksChanged?: boolean;
}>("project.updated", async (data, options) => {
  const { projectId, initiatorId } = data;
  if (!projectId) return;

  const message: ProjectBroadcastMessage = {
    type: "PROJECT_UPDATED",
    projectId,
    ...(data.linksChanged ? { linksChanged: true } : {}),
  };
  if (options?.requireDelivery)
    await publishRequiredProjectBroadcast(message, initiatorId);
  else broadcastToProject(projectId, message, initiatorId);
});

for (const eventName of taskUpdateEvents) {
  subscribeToEvent<TaskEvent>(eventName, async (data, options) => {
    const { projectId, initiatorId } = data;
    const taskId = data.taskId;

    if (!projectId || !taskId) return;
    let type: ProjectBroadcastMessage["type"];
    switch (eventName) {
      case "task.created":
        type = "TASK_CREATED";
        break;
      case "task.deleted":
        type = "TASK_DELETED";
        break;
      case "task-relation.created":
      case "task-relation.deleted":
        type = "TASK_RELATION_UPDATED";
        break;
      case "task.label_assigned":
      case "task.label_unassigned":
      case "task.label_created":
      case "task.labels_updated":
      case "task.label_deleted":
        type = "TASK_LABEL_UPDATED";
        break;
      case "comment.created":
      case "comment.deleted":
      case "comment.updated":
        type = "COMMENT_UPDATED";
        break;
      default:
        type = "TASK_UPDATED";
    }

    if (eventName === "task.label_deleted") {
      // Cascade deletion waits for this adapter operation rather than growing
      // the ordinary 100ms broadcast queue behind a slow Redis connection.
      await adapter?.publish({
        projectId,
        message: { type, projectId, taskId },
        excludeInitiatorId: initiatorId,
      });
      return;
    }

    const message = {
      type,
      projectId,
      taskId,
      sourceTaskId: data.sourceTaskId,
      targetTaskId: data.targetTaskId,
      ...(eventName === "task.status_changed" &&
        data.statusChangeId && { statusChangeId: data.statusChangeId }),
      ...(eventName === "task.title_changed" || data.titleChanged
        ? { taskTitleChanged: true }
        : {}),
    };
    if (type === "TASK_RELATION_UPDATED") {
      // The event belongs to the source, or to the task being deleted.
      // Keep IDs from a linked private project off this project's sockets.
      const linkedKey =
        taskId === data.sourceTaskId ? "targetTaskId" : "sourceTaskId";
      const linkedId = data[linkedKey];
      if (linkedId) {
        const [linked] = await getRelationTaskProject(linkedId);
        if (linked?.projectId !== projectId) {
          message[linkedKey] = undefined;
          if (linked && linkedKey === "targetTaskId") {
            broadcastToProject(linked.projectId, {
              type,
              projectId: linked.projectId,
              taskId: linkedId,
              targetTaskId: linkedId,
            });
          } else if (linked) {
            refreshParentBoards([linked]);
          }
        }
      }
    }
    if (options?.requireDelivery)
      await publishRequiredProjectBroadcast(message, initiatorId);
    else broadcastToProject(projectId, message, initiatorId);
    if (eventName === "task.status_changed" && !data.skipSubtaskParentRefresh) {
      refreshParentBoards(await getSubtaskParentProjects([taskId]), projectId);
    }
    if (eventName === "task.title_changed" || data.titleChanged) {
      refreshChildIndicators(await getSubtaskChildren([taskId]));
    }
  });
}

subscribeToEvent<{
  projectId: string;
  userId: string;
  tasks: Array<{ id: string; position: number; status?: string }>;
}>("tasks.reordered", async (data) => {
  broadcastToProject(data.projectId, {
    type: "TASKS_REORDERED",
    projectId: data.projectId,
    tasks: data.tasks,
  });
});
