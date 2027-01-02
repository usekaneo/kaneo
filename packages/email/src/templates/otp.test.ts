import { render } from "react-email";
import { createElement } from "react";
import { describe, expect, it } from "vite-plus/test";
import { OTP_EXPIRY_SECONDS } from "../otp-expiry";
import OtpEmail from "./otp";

describe("OtpEmail", () => {
  it("shows the code once with leading zeros intact in HTML and plain text", async () => {
    const email = createElement(OtpEmail, { otp: "001234" });
    const html = await render(email);
    const text = await render(email, { plainText: true });

    expect(OTP_EXPIRY_SECONDS).toBe(300);
    expect(html).toContain("This code expires in 5 minutes.");
    expect(html).not.toContain("15 minute");
    expect(html).not.toContain("Request details");
    expect(html).toContain(">001234<");
    expect(html.match(/001234/g)).toHaveLength(1);
    expect(text).toMatch(/^001234$/m);
    expect(text.match(/001234/g)).toHaveLength(1);
  });

  it("offers a one-time sign-in link next to the code", async () => {
    const signInLink =
      "https://kaneo.example/api/auth/otp-link/verify?token=abc123";
    const email = createElement(OtpEmail, {
      otp: "001234",
      signInLink,
      locale: "de-DE",
    });
    const html = await render(email);
    const text = await render(email, { plainText: true });

    expect(html).toContain(`href="${signInLink}"`);
    expect(html).toContain("Bei Kaneo anmelden");
    expect(text).toContain(signInLink);
    expect(html.match(/001234/g)).toHaveLength(1);
    expect(text.match(/001234/g)).toHaveLength(1);
  });

  it("renders the request details in the recipient's language", async () => {
    const html = await render(
      createElement(OtpEmail, {
        otp: "482913",
        locale: "de-DE",
        email: "maya@example.com",
        instance: "kaneo.example",
        requestedAt: new Date("2026-10-11T14:12:00Z"),
        device: { browser: "Safari", os: "iPhone" },
      }),
    );
    expect(html).toContain("5 Minuten");
    expect(html).toContain("Safari auf iPhone");
    expect(html).toContain("11. Okt. 2026");
    expect(html).toContain("kaneo.example");
  });
});
