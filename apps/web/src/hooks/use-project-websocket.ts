import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { reconcileProjectTaskDetails } from "@/lib/reconcile-project-task-details";
import { windowId, type ProjectBroadcastMessage } from "@kaneo/libs";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { getApiUrl } from "@/fetchers/get-api-url";
import { authClient } from "@/lib/auth-client";
import { evictProjectCache } from "@/lib/evict-project-cache";
import { reconcileTaskFieldDetails } from "@/lib/invalidate-project-field-values";
import { createProjectMessageHandler } from "./project-message-handler";

function getWsUrl(projectId: string) {
  const base = getApiUrl("ws");
  const wsBase = base.replace(/^http/, "ws");
  return `${wsBase}/${encodeURIComponent(projectId)}?windowId=${encodeURIComponent(windowId)}`;
}

const MAX_RETRIES = 5;
const BASE_DELAY = 1000; // 1 second

// Cloudflare closes idle WebSocket connections after 100 seconds of no traffic.
// We send a lightweight ping every 30 seconds to keep the connection alive.
const WS_PING_INTERVAL_MS = 30_000;

export function useProjectWebSocket(projectId: string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();

  useEffect(() => {
    if (!projectId || !session?.user?.id) return;
    const userId = session.user.id;

    // Each effect owns its sockets and timers. Late events from an old project
    // or session must not alter the next effect's connection or reconnect it.
    let disposed = false;
    let recovery = 0;
    let needsReconcile = false;
    let needsFieldReconcile = false;
    let flushQueued = false;
    let burstReconcileTimer: ReturnType<typeof setTimeout> | null = null;
    function reconcileBurst() {
      if (burstReconcileTimer !== null) clearTimeout(burstReconcileTimer);
      else markBoardCacheChanged(queryClient, projectId);
      burstReconcileTimer = setTimeout(() => {
        burstReconcileTimer = null;
        if (disposed) return;
        needsReconcile = true;
        flushPending();
      }, 200);
    }
    let activeSocket: WebSocket | null = null;
    let retries = 0;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let healthyTimeout: ReturnType<typeof setTimeout> | null = null;
    let pingInterval: ReturnType<typeof setInterval> | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;

    const messages = createProjectMessageHandler({
      projectId,
      queryClient,
      requestReconcile: () => {
        needsReconcile = true;
      },
      reconcileBurst,
      isReconcilePending: () => burstReconcileTimer !== null,
    });

    function clearPing() {
      if (pingInterval !== null) {
        clearInterval(pingInterval);
        pingInterval = null;
      }
    }

    function reconcile(recovering: boolean) {
      needsReconcile = true;
      needsFieldReconcile = true;
      if (recovering) {
        // The fresh snapshot also covers reads and bursts from before a
        // Redis gap, even when the browser kept the same socket.
        recovery++;
        if (burstReconcileTimer !== null) clearTimeout(burstReconcileTimer);
        burstReconcileTimer = null;
        reconcileProjectTaskDetails(queryClient, projectId);
      }
      flushPending();
    }

    function dispatch(message: ProjectBroadcastMessage, socket: WebSocket) {
      const observed = recovery;
      messages.dispatch(
        message,
        () => !disposed && activeSocket === socket && recovery === observed,
      );
    }

    function connect(reconnecting = false) {
      if (disposed) return;
      retryTimeout = null;
      const url = getWsUrl(projectId);
      const ws = new WebSocket(url);
      activeSocket = ws;

      ws.onopen = () => {
        if (disposed || activeSocket !== ws) return;
        reconcile(reconnecting);
        if (healthyTimeout !== null) clearTimeout(healthyTimeout);
        healthyTimeout = setTimeout(() => {
          healthyTimeout = null;
          if (disposed || activeSocket !== ws) return;
          retries = 0;
          if (fallbackInterval !== null) {
            clearInterval(fallbackInterval);
            fallbackInterval = null;
          }
        }, WS_PING_INTERVAL_MS);
        // Start keepalive pings to prevent Cloudflare idle timeout (100s)
        clearPing();
        pingInterval = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, WS_PING_INTERVAL_MS);
      };

      ws.onmessage = (event) => {
        if (disposed || activeSocket !== ws) return;
        try {
          const message: ProjectBroadcastMessage = JSON.parse(event.data);
          if (message.type === "PROJECT_UPDATED" && message.resync) {
            if (message.projectId === projectId) reconcile(true);
            return;
          }
          dispatch(message, ws);
        } catch {
          // Ignore malformed messages.
        }
      };

      ws.onclose = (event) => {
        if (disposed || activeSocket !== ws) return;
        clearPing();
        if (healthyTimeout !== null) {
          clearTimeout(healthyTimeout);
          healthyTimeout = null;
        }
        activeSocket = null;
        if (event?.code === 4001 || event?.code === 1008)
          messages.projectReads.cancel();

        // The provider ended this socket's session. Reconnect if another tab signed in again.
        if (event?.code === 4001) {
          void authClient
            .getSession()
            .then(({ data, error }) => {
              if (disposed) return;
              if (error && error.status !== 401) throw error;
              if (data?.user.id === userId) connect(true);
              else disposed = true;
            })
            .catch(() => {
              if (!disposed) scheduleReconnect();
            });
          return;
        }

        if (event?.code === 1008 && event.reason === "Workspace archived") {
          disposed = true;
          evictProjectCache(queryClient, projectId);
          void queryClient.invalidateQueries({
            queryKey: ["workspace-status"],
          });
          return;
        }

        if (
          event?.code === 1008 &&
          event.reason === "Workspace access revoked"
        ) {
          disposed = true;
          void queryClient.cancelQueries();
          queryClient.clear();
          void navigate({ to: "/dashboard" });
          return;
        }

        if (event?.code === 1008 && event.reason === "Project access revoked") {
          disposed = true;
          const workspaceId = queryClient
            .getQueryCache()
            .findAll({ queryKey: ["projects"] })
            .find((query) => query.queryKey[2] === projectId)?.queryKey[1];
          void Promise.resolve(
            typeof workspaceId === "string"
              ? navigate({
                  to: "/dashboard/workspace/$workspaceId",
                  params: { workspaceId },
                })
              : navigate({ to: "/dashboard" }),
          ).finally(() => {
            evictProjectCache(queryClient, projectId);
            void queryClient.invalidateQueries({ queryKey: ["projects"] });
          });
          return;
        }

        scheduleReconnect();
      };
    }
    function scheduleReconnect() {
      if (retries < MAX_RETRIES) {
        const delay = BASE_DELAY * 2 ** retries; // 1s, 2s, 4s, 8s, 16s
        retries += 1;
        retryTimeout = setTimeout(() => connect(true), delay);
      } else if (fallbackInterval === null) {
        // Refresh only when realtime delivery could not reconnect.
        fallbackInterval = setInterval(() => {
          reconcileProjectTaskDetails(queryClient, projectId, "poll");
          void queryClient.invalidateQueries({
            queryKey: ["tasks", projectId],
          });
          messages.projectReads.fields("reconcile");
          reconcileTaskFieldDetails(queryClient, projectId);
          messages.projectReads.hierarchy("reconcile");
        }, 30_000);
        flushPending();
      }
    }
    connect();
    function flushPending() {
      if (
        disposed ||
        flushQueued ||
        queryClient.getQueryState(["tasks", projectId])?.fetchStatus ===
          "fetching"
      )
        return;
      flushQueued = true;
      queueMicrotask(() => {
        flushQueued = false;
        if (
          disposed ||
          (!activeSocket && fallbackInterval === null) ||
          queryClient.getQueryState(["tasks", projectId])?.fetchStatus ===
            "fetching"
        )
          return;
        if (needsFieldReconcile) {
          needsFieldReconcile = false;
          messages.projectReads.fields("reconcile");
          reconcileTaskFieldDetails(queryClient, projectId);
        }
        if (needsReconcile) {
          needsReconcile = false;
          markBoardCacheChanged(queryClient, projectId);
          void queryClient.invalidateQueries({
            queryKey: ["tasks", projectId],
          });
          // A relation change missed while the socket was down reaches the
          // list's hierarchy through no message, so it is refetched too.
          messages.projectReads.hierarchy("reconcile");
        }
        const pending = Array.from(messages.pendingMessages.values());
        messages.pendingMessages.clear();
        const socket = activeSocket;
        for (const message of pending) {
          if (socket) dispatch(message, socket);
          else messages.invalidateDetails(message);
        }
      });
    }
    const unsubscribe = queryClient.getQueryCache().subscribe(({ query }) => {
      if (
        query.queryKey[0] === "tasks" &&
        query.queryKey[1] === projectId &&
        query.state.fetchStatus === "idle"
      )
        flushPending();
    });

    return () => {
      unsubscribe();
      if (healthyTimeout !== null) clearTimeout(healthyTimeout);
      messages.pendingMessages.clear();
      messages.projectReads.cancel();
      if (burstReconcileTimer !== null) clearTimeout(burstReconcileTimer);
      disposed = true;
      clearPing();
      if (fallbackInterval !== null) clearInterval(fallbackInterval);
      if (retryTimeout !== null) {
        clearTimeout(retryTimeout);
      }
      activeSocket?.close();
    };
  }, [
    projectId,
    session?.user?.id,
    session?.session?.id,
    queryClient,
    navigate,
  ]);
}
