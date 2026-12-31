import { expect, it } from "vite-plus/test";
import type { SavedAdminEmail } from "@/fetchers/admin/email-settings-types";
import { canKeepPassword, toForm, toValues } from "./mail-server-values";

const saved: SavedAdminEmail = {
  host: "smtp.example.com",
  port: 587,
  secure: false,
  username: "mailer",
  passwordConfigured: true,
  from: "kaneo@example.com",
  testedAt: null,
  codeSignInEnabled: false,
};

it("omits an untouched password so the saved one is kept", () => {
  const form = toForm(saved);
  expect(canKeepPassword(form, saved)).toBe(true);
  expect(toValues(form)).not.toHaveProperty("password");
});

it.each([{ host: "other.example.com" }, { port: "465" }, { username: "x" }])(
  "asks for the password again after changing %o",
  (change) => {
    expect(canKeepPassword({ ...toForm(saved), ...change }, saved)).toBe(false);
  },
);

it("drops a typed password when there is no username", () => {
  const values = toValues({ ...toForm(saved), username: " ", password: "p" });
  expect(values.username).toBeNull();
  expect(values).not.toHaveProperty("password");
});
