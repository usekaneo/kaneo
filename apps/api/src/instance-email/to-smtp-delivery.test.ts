import { expect, it, vi } from "vite-plus/test";
import { toSmtpDelivery } from "./to-smtp-delivery";

vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "203.0.114.10" }],
}));

const server = {
  host: "smtp.example.com",
  port: 587,
  secure: false,
  username: null,
  password: null,
  from: "kaneo@example.com",
};

it("connects to the checked address, names the host for TLS, and requires it", async () => {
  expect((await toSmtpDelivery(server)).transport).toEqual({
    host: "203.0.114.10",
    servername: "smtp.example.com",
    port: 587,
    secure: false,
    requireTLS: true,
    ignoreTLS: false,
  });
});
