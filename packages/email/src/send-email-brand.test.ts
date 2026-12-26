import { render } from "react-email";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { setBrandNameResolver } from "./brand";
import {
  sendMagicLinkEmail,
  sendNotificationEmail,
  sendPasswordResetEmail,
} from "./send-email";

const smtp = vi.hoisted(() => ({ sendMail: vi.fn().mockResolvedValue({}) }));
vi.mock("nodemailer", () => ({ createTransport: () => smtp }));
vi.mock("dotenv-mono", () => ({ config: () => {} }));
vi.mock("react-email", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-email")>();
  return { ...original, render: vi.fn(original.render) };
});

describe("email instance name", () => {
  beforeEach(() => {
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_FROM", "kaneo@example.test");
    smtp.sendMail.mockClear();
  });
  afterEach(() => {
    setBrandNameResolver(async () => null);
    vi.unstubAllEnvs();
  });

  it("preserves the task title and localizes the notification action", async () => {
    setBrandNameResolver(async () => "Acme");
    const title = "You were assigned to Upgrade Kaneo";
    await sendNotificationEmail("member@example.test", title, {
      title,
      message: "Upgrade Kaneo",
      actionUrl: "https://kaneo.example/task/1",
      locale: "zh-TW",
    });
    const message = smtp.sendMail.mock.calls[0]?.[0];
    expect(message.subject).toBe(title);
    expect(message.html).toContain("在 Kaneo 中開啟");
    expect(message.html).toContain("有一則通知符合你的通知設定。");
  });

  it("resolves the password reset subject to a string using one name per send", async () => {
    const resolveName = vi.fn().mockResolvedValue("Acme $&");
    setBrandNameResolver(resolveName);
    await sendPasswordResetEmail(
      "member@example.test",
      (name) => `${name}-Passwort zurücksetzen`,
      {
        resetLink: "https://example.test/reset",
        userName: "Upgrade Kaneo",
        locale: "de-DE",
      },
    );
    expect(resolveName).toHaveBeenCalledTimes(1);
    const { subject, html } = smtp.sendMail.mock.calls[0]?.[0] ?? {};
    expect(subject).toBe("Acme $&-Passwort zurücksetzen");
    expect(html).toContain("Acme $&amp;");
    expect(html).toContain("Upgrade Kaneo");
    expect(html).toContain('lang="de"');
    expect(html).toContain("Passwort zurücksetzen");
    expect(html).toContain('href="https://example.test/reset"');
  });

  it("uses the same name in the body and subject across concurrent sends", async () => {
    const gate = Promise.withResolvers<void>();
    const ready = Promise.withResolvers<void>();
    const original =
      await vi.importActual<typeof import("react-email")>("react-email");
    vi.mocked(render).mockImplementationOnce(async (template) => {
      const html = await original.render(template);
      ready.resolve();
      await gate.promise;
      return html;
    });
    const resolveName = vi
      .fn()
      .mockResolvedValueOnce("Alpha")
      .mockResolvedValueOnce("Beta");
    setBrandNameResolver(resolveName);
    const send = (recipient: string, locale: string) =>
      sendMagicLinkEmail(
        `${recipient}@example.test`,
        (name) => `Login for ${name}`,
        {
          magicLink: `https://example.test/sign-in/${recipient}`,
          locale,
        },
      );
    const first = send("first", "da_DK");
    await ready.promise;
    try {
      await send("second", "en-US");
    } finally {
      gate.resolve();
    }
    await first;
    expect(resolveName).toHaveBeenCalledTimes(2);
    const [second, firstMessage] = smtp.sendMail.mock.calls.map(
      ([message]) => message,
    );
    expect(second).toMatchObject({
      to: "second@example.test",
      subject: "Login for Beta",
      html: expect.stringContaining("Beta"),
    });
    expect(firstMessage).toMatchObject({
      to: "first@example.test",
      subject: "Login for Alpha",
      html: expect.stringContaining("Alpha"),
    });
    expect(firstMessage.html).toContain('lang="da"');
    expect(firstMessage.html).toContain("Sikkerhedsmail fra Kaneo");
    expect(firstMessage.html).toContain(
      'href="https://example.test/sign-in/first"',
    );
    expect(second.html).toContain('href="https://example.test/sign-in/second"');
  });
});
