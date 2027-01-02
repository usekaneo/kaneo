import { createHmac } from "node:crypto";

export type ForgeProvider = "gitea" | "gitlab";
type Issue = { number: number; title: string; body: string; state: string };

/** An in-memory Gitea and GitLab server that records which repository is used. */
export function createFakeForge() {
  const issues = new Map<string, Issue[]>();
  const writes: string[] = [];
  const requests: string[] = [];

  const issuesOf = (repository: string) => {
    const list = issues.get(repository) ?? [];
    issues.set(repository, list);
    return list;
  };

  function render(provider: ForgeProvider, repository: string, issue: Issue) {
    const url = `https://${provider}.test/${repository}`;
    return provider === "gitea"
      ? {
          ...issue,
          html_url: `${url}/issues/${issue.number}`,
          labels: [],
          user: { login: "octo" },
        }
      : {
          iid: issue.number,
          title: issue.title,
          description: issue.body,
          state: issue.state === "closed" ? "closed" : "opened",
          web_url: `${url}/-/issues/${issue.number}`,
          labels: [],
          author: { username: "octo" },
        };
  }

  function respond(method: string, url: URL, body: Record<string, unknown>) {
    if (url.pathname.endsWith("/user")) return { id: 1, login: "bot" };
    const gitea = url.pathname.match(/^\/api\/v1\/repos\/([^/]+\/[^/]+)(.*)$/);
    const gitlab = url.pathname.match(/^\/api\/v4\/projects\/([^/]+)(.*)$/);
    const match = gitea ?? gitlab;
    if (!match) return undefined;
    const provider = gitea ? "gitea" : "gitlab";
    const repository = decodeURIComponent(match[1]!);
    const rest = match[2]!;
    if (method !== "GET") writes.push(`${method} ${repository}${rest}`);
    if (rest === "") return { id: 1, name: repository, private: false };
    const list = issuesOf(repository);
    if (rest === "/issues" && method === "POST") {
      const issue = {
        number: list.length + 1,
        title: String(body.title),
        body: String(body.body ?? body.description ?? ""),
        state: "open",
      };
      list.push(issue);
      return render(provider, repository, issue);
    }
    if (rest === "/issues")
      return url.searchParams.get("page") === "1"
        ? list.map((issue) => render(provider, repository, issue))
        : [];
    const number = Number(rest.match(/^\/issues\/(\d+)$/)?.[1]);
    const issue = list.find((item) => item.number === number);
    if (issue) {
      if (body.title) issue.title = String(body.title);
      return render(provider, repository, issue);
    }
    return method === "GET" ? [] : { id: 1, name: body.name ?? "" };
  }

  return {
    issuesOf,
    writes,
    requests,
    async fetch(input: string | URL, init?: RequestInit) {
      const url = new URL(input);
      requests.push(url.href);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      return Response.json(respond(init?.method ?? "GET", url, body) ?? null);
    },
  };
}

type WebhookEvent = {
  provider: ForgeProvider;
  repository: string;
  secret: string;
  number: number;
  title: string;
};

function signed(event: WebhookEvent, name: string, payload: unknown) {
  const body = JSON.stringify(payload);
  return {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      ...(event.provider === "gitea"
        ? {
            "x-gitea-event": name,
            "x-gitea-signature": createHmac("sha256", event.secret)
              .update(body)
              .digest("hex"),
          }
        : { "x-gitlab-token": event.secret }),
    },
  };
}

export function issueWebhook(
  event: WebhookEvent & { action: "opened" | "closed" },
) {
  const { provider, repository, number, title, action } = event;
  const url = `https://${provider}.test/${repository}`;
  const [owner, name] = repository.split("/");
  const state = action === "closed" ? "closed" : "open";
  return signed(
    event,
    "issues",
    provider === "gitea"
      ? {
          action,
          issue: {
            number,
            title,
            body: "Synthetic issue",
            state,
            html_url: `${url}/issues/${number}`,
            labels: [],
            user: { login: "octo" },
          },
          repository: { owner: { login: owner }, name, html_url: url },
        }
      : {
          object_kind: "issue",
          user: { username: "octo" },
          object_attributes: {
            iid: number,
            title,
            description: "Synthetic issue",
            state: state === "closed" ? "closed" : "opened",
            url: `${url}/-/issues/${number}`,
            action: action === "closed" ? "close" : "open",
          },
          labels: [],
          project: { web_url: url, path_with_namespace: repository },
        },
  );
}

export function pullRequestWebhook(event: WebhookEvent & { branch: string }) {
  const { provider, repository, number, title, branch } = event;
  const url = `https://${provider}.test/${repository}`;
  const [owner, name] = repository.split("/");
  return signed(
    event,
    "pull_request",
    provider === "gitea"
      ? {
          action: "opened",
          pull_request: {
            number,
            title,
            body: null,
            state: "open",
            draft: false,
            merged: false,
            html_url: `${url}/pulls/${number}`,
            head: { ref: branch },
            user: { login: "octo" },
          },
          repository: { owner: { login: owner }, name, html_url: url },
        }
      : {
          object_kind: "merge_request",
          user: { username: "octo" },
          object_attributes: {
            iid: number,
            title,
            description: null,
            state: "opened",
            draft: false,
            source_branch: branch,
            target_branch: "main",
            url: `${url}/-/merge_requests/${number}`,
            action: "open",
          },
          project: { web_url: url, path_with_namespace: repository },
        },
  );
}
