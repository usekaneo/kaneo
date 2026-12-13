import { render } from "react-email";
import { createElement } from "react";
import { describe, expect, it } from "vite-plus/test";
import MagicLinkEmail from "./magic-link";

describe("MagicLinkEmail", () => {
  it("renders Japanese copy for a Japanese locale", async () => {
    const html = await render(
      createElement(MagicLinkEmail, {
        magicLink: "https://kaneo.example/auth",
        locale: "ja-JP",
      }),
    );
    expect(html).toContain("Kaneo にサインイン");
    expect(html).toContain("Kaneo セキュリティメール");
  });

  it("renders Danish copy for a Danish locale", async () => {
    const html = await render(
      createElement(MagicLinkEmail, {
        magicLink: "https://kaneo.example/auth",
        locale: "da-DK",
        email: "mette@example.com",
      }),
    );
    expect(html).toContain('lang="da"');
    expect(html).toContain("Log ind på Kaneo");
    expect(html).toContain("Sikkerhedsmail fra Kaneo");
    expect(html).toContain("Hjælp");
  });

  it("renders Danish copy for an underscore-form locale", async () => {
    const html = await render(
      createElement(MagicLinkEmail, {
        magicLink: "https://kaneo.example/auth",
        locale: "da_DK",
      }),
    );
    expect(html).toContain('lang="da"');
    expect(html).toContain("Log ind på Kaneo");
  });

  it("renders Traditional Chinese copy for a zh-TW locale", async () => {
    const html = await render(
      createElement(MagicLinkEmail, {
        magicLink: "https://kaneo.example/auth",
        locale: "zh-TW",
      }),
    );
    expect(html).toContain("登入 Kaneo");
    expect(html).toContain("Kaneo 安全性通知");
  });
});
