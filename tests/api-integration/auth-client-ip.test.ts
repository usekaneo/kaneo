import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";

beforeEach(resetTestDatabase);
afterEach(() => vi.unstubAllEnvs());
describe("Better Auth session IP with trusted transport", () => {
  it.each([
    ["none", "1.2.3.4, 203.0.113.9", "127.0.0.1", "sign-in/anonymous"],
    ["127.0.0.0/8", "1.2.3.4, 203.0.113.9", "203.0.113.9", "sign-in/anonymous"],
    [
      "127.0.0.0/8,172.19.0.5",
      "203.0.113.9, 172.19.0.5",
      "203.0.113.9",
      "sign-up/email",
    ],
    ["127.0.0.0/8,172.19.0.5", "203.0.113.40", "203.0.113.40", "sign-up/email"],
  ])(
    "records the client under %s with forwarded addresses %s",
    async (policy, forwardedFor, expected, path) => {
      vi.stubEnv("TRUSTED_PROXIES", policy);
      const guest = path === "sign-in/anonymous";
      if (guest) await createWorkspaceMember();
      const { app } = createApp();
      const server = serve({
        fetch: app.fetch,
        hostname: "127.0.0.1",
        port: 0,
      });
      await once(server, "listening");
      try {
        const response = await fetch(
          `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth/${path}`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              Origin: "http://localhost:5173",
              "x-kaneo-client-ip": "1.2.3.4",
              "cf-connecting-ip": "5.6.7.8",
              "x-forwarded-for": forwardedFor,
            },
            body: guest
              ? "{}"
              : JSON.stringify({
                  email: "ip@example.com",
                  password: "TestPassw0rd!23",
                  name: "IP Probe",
                }),
          },
        );
        expect(response.status, await response.text()).toBe(200);
        const sessions = await db.select().from(schema.sessionTable);
        expect(sessions).toHaveLength(1);
        expect(sessions[0].ipAddress).toBe(expected);
      } finally {
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        );
      }
    },
  );
});
