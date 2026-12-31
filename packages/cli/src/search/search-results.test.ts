import { describe, expect, it } from "vite-plus/test";
import type { SearchHit } from "../api/search.js";
import { plainCapabilities } from "../render/capabilities.js";
import { makeUi } from "../render/ui.js";
import { stringWidth } from "../render/width.js";
import { renderSearch } from "./render-search.js";
import {
  normalizeSearchResults,
  type SearchContext,
} from "./search-results.js";

const context: SearchContext = {
  type: "all",
  workspaceId: "ws_acme",
  workspaceSlug: "acme-studio",
  webUrl: "https://kaneo.test",
};

const base = { createdAt: "2026-10-07T19:19:55.746Z", relevanceScore: 3 };

const task: SearchHit = {
  ...base,
  id: "t1",
  type: "task",
  title: "Fix login redirect",
  description: "<p>After the device   approval</p>",
  projectId: "p_kan",
  projectName: "Kaneo Web",
  projectSlug: "kan",
  workspaceId: "ws_acme",
  userName: "Ada Lovelace",
  taskNumber: 1,
  priority: "high",
  status: "in-progress",
};

const project: SearchHit = {
  ...base,
  id: "p_kan",
  type: "project",
  title: "Kaneo Web",
  projectId: "p_kan",
  projectSlug: "kan",
  workspaceId: "ws_acme",
};

const comment: SearchHit = {
  ...base,
  id: "a1",
  type: "comment",
  title: "Comment on Fix login redirect",
  content: "Still broken on Safari",
  projectId: "p_kan",
  projectSlug: "kan",
  workspaceId: "ws_acme",
  userName: "Grace Hopper",
  taskNumber: 1,
};

const activity: SearchHit = {
  ...comment,
  id: "a2",
  type: "activity",
  title: "status_changed on Fix login redirect",
  content: "x".repeat(300),
};

const ownWorkspace: SearchHit = {
  ...base,
  id: "ws_acme",
  type: "workspace",
  title: "Acme Studio",
  workspaceId: "ws_acme",
};

const otherWorkspace: SearchHit = {
  ...ownWorkspace,
  id: "ws_side",
  type: "workspace",
  title: "Side Project",
  workspaceId: "ws_side",
};

describe("normalizeSearchResults", () => {
  it("maps a task to the stable result shape", () => {
    expect(normalizeSearchResults([task], context)).toEqual([
      {
        type: "task",
        id: "t1",
        title: "Fix login redirect",
        ticketId: "KAN-1",
        status: "in-progress",
        priority: "high",
        snippet: "After the device approval",
        projectId: "p_kan",
        projectKey: "KAN",
        projectName: "Kaneo Web",
        workspaceId: "ws_acme",
        assignee: "Ada Lovelace",
        author: null,
        createdAt: "2026-10-07T19:19:55.746Z",
        url: "https://kaneo.test/dashboard/workspace/ws_acme/project/p_kan/task/t1",
      },
    ]);
  });

  it("only links known, distinct hits in this workspace", () => {
    const results = normalizeSearchResults(
      [
        project,
        ownWorkspace,
        otherWorkspace,
        ownWorkspace,
        { ...task, type: "document" },
      ],
      context,
    );
    expect(results.map((result) => result.url)).toEqual([
      "https://kaneo.test/dashboard/workspace/ws_acme/project/p_kan/board",
      "https://kaneo.test/dashboard/workspace/ws_acme",
    ]);
    expect(results[0]).toMatchObject({ projectKey: "KAN", ticketId: null });
  });

  it("keeps only the requested kind, even when the server mixes comments into activity", () => {
    const results = normalizeSearchResults([task, comment, activity], {
      ...context,
      type: "activities",
    });
    expect(results.map((result) => result.id)).toEqual(["a2"]);
    expect(results[0]?.snippet).toHaveLength(200);
    expect(results[0]?.snippet?.endsWith("…")).toBe(true);
  });

  it("preserves plain comments and links through the ticket id", () => {
    const [first] = normalizeSearchResults(
      [{ ...comment, content: "Use <3\n\nand a < b > c" }],
      context,
    );
    expect(first).toMatchObject({
      ticketId: "KAN-1",
      snippet: "Use <3 and a < b > c",
      author: "Grace Hopper",
      assignee: null,
      url: "https://kaneo.test/acme-studio/task/KAN-1",
    });
  });

  it("falls back to the project board when the workspace slug is unknown", () => {
    const [result] = normalizeSearchResults([comment], {
      ...context,
      workspaceSlug: null,
    });
    expect(result?.url).toBe(
      "https://kaneo.test/dashboard/workspace/ws_acme/project/p_kan/board",
    );
  });

  it("keeps only results from the project passed with -p", () => {
    const elsewhere: SearchHit = {
      ...project,
      id: "p_mob",
      projectId: "p_mob",
      projectSlug: "mob",
    };
    const results = normalizeSearchResults(
      [
        task,
        project,
        elsewhere,
        ownWorkspace,
        { ...task, id: "m2", projectId: "p_mob" },
        comment,
      ],
      {
        ...context,
        projectId: "p_kan",
      },
    );
    expect(results.map((result) => `${result.type}:${result.id}`)).toEqual([
      "task:t1",
      "project:p_kan",
      "comment:a1",
    ]);
  });
});

describe("renderSearch", () => {
  const results = normalizeSearchResults(
    [
      { ...task, title: "Fix login redirect after device approval" },
      project,
      comment,
      {
        ...task,
        id: "t2",
        taskNumber: 6,
        title: "Review API error shape",
        status: "in_review",
      },
    ],
    context,
  );
  const screen = { query: "login", results, limit: 4 };

  it("groups matching tasks and shows when more results are available", () => {
    const lines = renderSearch(makeUi(plainCapabilities), {
      ...screen,
      more: true,
    });
    expect(lines.slice(1, 10)).toEqual([
      "  Tasks 2",
      "    KAN-1  Fix login redirect after device approval  ● In Progress",
      "    KAN-6  Review API error shape                    ● In Review",
      "",
      "  Projects 1",
      "    KAN  Kaneo Web",
      "",
      "  Comments 1",
      "    KAN-1  Still broken on Safari  Grace Hopper",
    ]);
    expect(lines.at(-2)).toContain("--limit");
  });

  it("fits narrow terminals without hiding the task reference", () => {
    const ui = makeUi({ ...plainCapabilities, columns: 32 });
    const lines = renderSearch(ui, { ...screen, more: false });
    expect(lines[2]).toMatch(/KAN-1 .*…/u);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(32);
  });
});
