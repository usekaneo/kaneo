import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ActiveSession } from "@/fetchers/user/session-types";
import { SessionRow } from "./session-row";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/lib/format", () => ({
  formatRelativeTime: () => "recently",
  formatDateMedium: () => "Oct 27, 2026",
}));

const session: ActiveSession = {
  id: "session-1",
  browser: "Firefox",
  os: "Linux",
  ipAddress: null,
  current: false,
  createdAt: "2026-10-27T08:00:00.000Z",
  lastActiveAt: "2026-10-27T08:00:00.000Z",
  expiresAt: "2026-11-27T08:00:00.000Z",
};

afterEach(cleanup);

describe("SessionRow", () => {
  it.each([null, " ", "0.0.0.0", "0000:0::0000"])(
    "hides missing or unspecified IP %s",
    (ipAddress) => {
      render(<SessionRow session={{ ...session, ipAddress }} />);
      expect(screen.getByText(/^settings:sessions.lastActive/)).toBeVisible();
    },
  );

  it("shows a loopback address and only offers revocation for another session", () => {
    const other = { ...session, ipAddress: "::1", os: null };
    const onRevoke = vi.fn();
    const { rerender } = render(
      <SessionRow session={other} onRevoke={onRevoke} />,
    );
    expect(screen.getByText("Firefox")).toBeVisible();
    expect(screen.getByText(/^::1 /)).toBeVisible();
    expect(screen.getByRole("button")).toBeEnabled();

    rerender(
      <SessionRow session={{ ...other, current: true }} onRevoke={onRevoke} />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});
