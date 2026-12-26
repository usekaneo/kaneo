import { describe, expect, it } from "vite-plus/test";
import {
  basicAuthorization,
  MISSING_CLOUD_TOKEN_MESSAGE,
  MISSING_EMAIL_MESSAGE,
  MISSING_SERVER_TOKEN_MESSAGE,
  resolveJiraAuth,
} from "./auth.js";

const CLOUD = { baseUrl: "https://acme.atlassian.net", cloud: true };
const SERVER = { baseUrl: "https://jira.example.com", cloud: false };

describe("resolveJiraAuth", () => {
  it("needs the Atlassian account email on Jira Cloud", () => {
    expect(() =>
      resolveJiraAuth(CLOUD, { email: "  ", apiToken: "token-1" }),
    ).toThrow(MISSING_EMAIL_MESSAGE);
  });

  it("asks for a token before anything else", () => {
    expect(() => resolveJiraAuth(CLOUD, { email: "a@b.c" })).toThrow(
      MISSING_CLOUD_TOKEN_MESSAGE,
    );
    expect(() => resolveJiraAuth(SERVER, { apiToken: " " })).toThrow(
      MISSING_SERVER_TOKEN_MESSAGE,
    );
  });
});

describe("basicAuthorization", () => {
  it("encodes non-ASCII credentials as UTF-8", () => {
    expect(basicAuthorization("zoë@example.com", "pässword")).toBe(
      `Basic ${Buffer.from("zoë@example.com:pässword", "utf8").toString("base64")}`,
    );
  });
});
