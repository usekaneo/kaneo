import { formatWait, retryAfterMs } from "./retry-after.js";

export type KaneoWorkspace = { id: string; name: string; slug?: string };
export type KaneoProject = { id: string; name: string; slug: string };
export type KaneoColumn = { id: string; name: string; slug: string };
export type KaneoTask = { id: string; title: string; number: number };
export type KaneoLabel = { id: string; name: string; color: string };
export type KaneoMember = { id: string; name: string; email: string };

// Kaneo denies a rate-limited key with 429 and a Retry-After that already
// covers its silence window, so one wait is enough. Cap automatic waits so an
// import doesn't look hung on long windows or exhausted usage quotas.
const MAX_RATE_LIMIT_WAIT_MS = 5 * 60_000;
const MAX_RATE_LIMIT_RETRIES = 3;

type LimitKind = "rate" | "quota";
type LimitHandler = (waitMs: number, kind: LimitKind) => void;

// A proxy can return headers immediately but leave the 429 body open.
// Only inspect a short, complete diagnostic. Otherwise trust the headers.
async function limitMessage(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const timer = setTimeout(() => {
    void reader.cancel().catch(() => {});
  }, 250);
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return (text + decoder.decode()).trim();
      size += value.byteLength;
      if (size > 4096) {
        void reader.cancel().catch(() => {});
        return "";
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}

async function limitKind(response: Response): Promise<LimitKind | "unknown"> {
  const { headers } = response;
  // A quota denial can also carry headers for the key's separate rate window.
  const text = await limitMessage(response);
  let message: unknown = text;
  try {
    message = JSON.parse(text)?.message;
  } catch {
    // Older servers can return a plain-text denial.
  }
  if (message === "API key usage limit exceeded") return "quota";
  if (
    message === "Rate limit exceeded" ||
    headers.has("X-RateLimit-Limit") ||
    headers.has("X-RateLimit-Remaining") ||
    headers.has("X-RateLimit-Reset")
  )
    return "rate";
  return "unknown";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  try {
    const url = new URL(trimmed);
    let path = url.pathname.replace(/\/+$/, "");
    if (path === "/api" || path.endsWith("/api")) {
      path = path.replace(/\/?api$/, "") || "/";
    }
    return `${url.protocol}//${url.host}${path === "/" ? "" : path}`;
  } catch {
    return trimmed.replace(/\/api\/?$/, "").replace(/\/+$/, "");
  }
}

export class KaneoClient {
  readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly onRateLimit: LimitHandler;

  constructor(options: {
    baseUrl: string;
    apiKey: string;
    onRateLimit?: LimitHandler;
  }) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.apiKey = options.apiKey;
    this.onRateLimit = options.onRateLimit ?? (() => {});
  }

  listWorkspaces(): Promise<KaneoWorkspace[]> {
    return this.request<KaneoWorkspace[]>("/api/auth/organization/list");
  }

  listProjects(workspaceId: string): Promise<KaneoProject[]> {
    return this.request<KaneoProject[]>(
      `/api/project?workspaceId=${encodeURIComponent(workspaceId)}`,
    );
  }

  listMembers(workspaceId: string): Promise<KaneoMember[]> {
    return this.request<KaneoMember[]>(
      `/api/workspace/${encodeURIComponent(workspaceId)}/members`,
    );
  }

  createProject(input: {
    name: string;
    workspaceId: string;
    icon: string;
    slug: string;
  }): Promise<KaneoProject> {
    return this.request<KaneoProject>("/api/project", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  listColumns(projectId: string): Promise<KaneoColumn[]> {
    return this.request<KaneoColumn[]>(
      `/api/column/${encodeURIComponent(projectId)}`,
    );
  }

  createColumn(
    projectId: string,
    input: { name: string; isFinal?: boolean },
  ): Promise<KaneoColumn> {
    return this.request<KaneoColumn>(
      `/api/column/${encodeURIComponent(projectId)}`,
      { method: "POST", body: JSON.stringify(input) },
    );
  }

  deleteColumn(columnId: string): Promise<unknown> {
    return this.request(`/api/column/${encodeURIComponent(columnId)}`, {
      method: "DELETE",
    });
  }

  createTask(
    projectId: string,
    input: {
      title: string;
      description: string;
      status: string;
      priority: string;
      dueDate?: string;
      userId?: string;
    },
  ): Promise<KaneoTask> {
    return this.request<KaneoTask>(
      `/api/task/${encodeURIComponent(projectId)}`,
      { method: "POST", body: JSON.stringify(input) },
    );
  }

  // Never use PUT /label/:id/task: it moves an existing label row off
  // whichever task already had it. This upserts in both scopes.
  createLabel(input: {
    name: string;
    color: string;
    workspaceId: string;
    taskId?: string;
  }): Promise<KaneoLabel> {
    return this.request<KaneoLabel>("/api/label", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  createTaskRelation(input: {
    sourceTaskId: string;
    targetTaskId: string;
    relationType: "subtask" | "blocks" | "related";
  }): Promise<unknown> {
    return this.request("/api/task-relation", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  createComment(
    taskId: string,
    content: string,
    externalUserName?: string,
  ): Promise<unknown> {
    return this.request(`/api/comment/${encodeURIComponent(taskId)}`, {
      method: "POST",
      body: JSON.stringify({
        content,
        ...(externalUserName
          ? { externalUserName, externalSource: "planka" }
          : {}),
      }),
    });
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await this.send(path, init);
      if (res.status !== 429) return this.parse<T>(path, res);
      const received = Date.now();
      const waitMs = retryAfterMs(res.headers.get("Retry-After"), received);
      const kind = await limitKind(res);
      const tooLong = waitMs !== null && waitMs > MAX_RATE_LIMIT_WAIT_MS;
      if (waitMs === null || tooLong || attempt >= MAX_RATE_LIMIT_RETRIES) {
        // Older servers only distinguished long quota waits by the absence of rate headers.
        if (kind === "quota" || (kind === "unknown" && tooLong)) {
          const retry =
            waitMs === null ? "" : `retry in about ${formatWait(waitMs)} or `;
          throw new Error(
            `Kaneo ${path}: API key usage limit reached (HTTP 429); ${retry}raise the key's limits`,
          );
        }
        if (tooLong) {
          throw new Error(
            `Kaneo ${path}: rate limited (HTTP 429) for about ${formatWait(waitMs)}, which exceeds the ${formatWait(MAX_RATE_LIMIT_WAIT_MS)} max wait; run again later`,
          );
        }
        throw new Error(
          `Kaneo ${path}: rate limited (HTTP 429), Kaneo throttled this API key; run again later`,
        );
      }
      this.onRateLimit(waitMs, kind === "quota" ? "quota" : "rate");
      const remaining = waitMs - Math.max(0, Date.now() - received);
      if (remaining > 0) await sleep(remaining);
    }
  }

  private async send(path: string, init?: RequestInit): Promise<Response> {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${this.apiKey}`);
    headers.set("Accept", "application/json");
    if (init?.body != null && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    try {
      return await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Kaneo ${path}: ${reason}`);
    }
  }

  private async parse<T>(path: string, res: Response): Promise<T> {
    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        body = text;
      }
    }

    if (!res.ok) {
      throw new Error(`Kaneo ${path}: ${describeError(body, res.status)}`);
    }

    return body as T;
  }
}

function describeError(body: unknown, status: number): string {
  if (status === 401) {
    return "unauthorized (HTTP 401), check your Kaneo API key";
  }
  if (typeof body === "object" && body !== null) {
    const record = body as Record<string, unknown>;
    for (const key of ["message", "error"]) {
      const value = record[key];
      if (typeof value === "string" && value.length > 0) return value;
    }
  }
  if (typeof body === "string" && body.length > 0) {
    return body.length > 300 ? `${body.slice(0, 300)}…` : body;
  }
  return `HTTP ${status}`;
}
