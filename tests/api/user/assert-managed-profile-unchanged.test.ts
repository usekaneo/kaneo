import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

const { getManagedProfile } = vi.hoisted(() => ({
  getManagedProfile: vi.fn(),
}));

vi.mock("../../../apps/api/src/user/controllers/get-managed-profile", () => ({
  default: getManagedProfile,
}));

const { default: assertManagedProfileUnchanged } =
  await import("../../../apps/api/src/user/controllers/assert-managed-profile-unchanged");

describe("assertManagedProfileUnchanged", () => {
  beforeEach(() => {
    vi.stubEnv("CUSTOM_OAUTH_MANAGED_PROFILE_FIELDS", "name");
    getManagedProfile.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(["/callback/:id", "/verify-email", undefined])(
    "leaves user updates on %o alone",
    async (path) => {
      await expect(
        assertManagedProfileUnchanged(
          { name: "Janet" },
          { path, context: { session: { user: { id: "self" } } } },
        ),
      ).resolves.toBeUndefined();
      expect(getManagedProfile).not.toHaveBeenCalled();
    },
  );
});
