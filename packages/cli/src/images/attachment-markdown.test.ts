import { describe, expect, it } from "vite-plus/test";
import {
  appendToDescription,
  commentWithFiles,
  type UploadedFile,
} from "./attachment-markdown.js";

const shot: UploadedFile = {
  name: "login_page-v2.png",
  url: "http://localhost:1337/api/asset/a1",
  contentType: "image/png",
  size: 120,
  kind: "image",
};

const spec: UploadedFile = {
  name: 'spec "final".pdf',
  url: "http://localhost:1337/api/asset/p1",
  contentType: "application/pdf",
  size: 2048,
  kind: "attachment",
};

const markdown = "![login page v2](http://localhost:1337/api/asset/a1)";

describe("appendToDescription", () => {
  it("appends editor Markdown and escaped attachment tags in order", () => {
    expect(appendToDescription("Steps:\n\n1. Log in\n\n", [shot, spec])).toBe(
      [
        "Steps:\n\n1. Log in",
        markdown,
        '<kaneo-attachment url="http://localhost:1337/api/asset/p1" filename="spec &quot;final&quot;.pdf" mime-type="application/pdf" size="2048" />',
      ].join("\n\n"),
    );
  });

  it("escapes image names and destinations in an empty description", () => {
    const draft = { ...shot, name: "[draft].png", url: "http://h/a b" };
    expect(appendToDescription(null, [draft])).toBe(
      "![\\[draft\\]](<http://h/a b>)",
    );
  });
});

describe("commentWithFiles", () => {
  it("puts the message first", () => {
    expect(commentWithFiles(" Broken here ", [shot])).toBe(
      `Broken here\n\n${markdown}`,
    );
    expect(commentWithFiles("", [shot])).toBe(markdown);
  });
});
