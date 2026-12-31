import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { describe, expect, it } from "vite-plus/test";
import { createPlaintextRelay } from "./test-support/smtp-relay";
import { verifySmtpConnection } from "./verify-smtp-connection";

const plaintextEnv = (port: number) => ({
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: String(port),
  SMTP_FROM: "kaneo@example.test",
  SMTP_SECURE: "false",
  SMTP_REQUIRE_TLS: "false",
});

describe("verifySmtpConnection", () => {
  it("reports a missing host or sender as not configured", async () => {
    await expect(
      verifySmtpConnection(1000, { SMTP_HOST: "smtp.example.test" }),
    ).resolves.toEqual({ status: "not_configured" });
  });

  it("connects to the relay without sending mail", async () => {
    const relay = await createPlaintextRelay();
    try {
      await expect(
        verifySmtpConnection(1000, plaintextEnv(relay.port)),
      ).resolves.toEqual({ status: "ok" });
      expect(
        relay.commands.some((line) => /^(AUTH|MAIL|RCPT|DATA)/.test(line)),
      ).toBe(false);
    } finally {
      await relay.close();
    }
  });

  it("bounds a stalled connection and returns only a safe error category", async () => {
    const sockets = new Set<Socket>();
    const silent = createServer((socket) => sockets.add(socket));
    silent.listen(0, "127.0.0.1");
    await once(silent, "listening");
    const address = silent.address();
    if (!address || typeof address === "string") throw new Error("No port");
    const started = Date.now();
    try {
      const result = await verifySmtpConnection(200, {
        ...plaintextEnv(address.port),
        SMTP_PASSWORD: "super-secret-password",
        SMTP_USER: "someone",
      });
      expect(result).toEqual({
        status: "failed",
        code: expect.stringMatching(/^E[A-Z]+$/),
      });
      expect(Date.now() - started).toBeLessThan(2000);
    } finally {
      for (const socket of sockets) socket.destroy();
      silent.close();
    }
  });
});
