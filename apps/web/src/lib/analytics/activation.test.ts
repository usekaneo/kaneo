import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { trackFirstTask, trackSignup } from "./activation";

const plausible = vi.fn();

beforeEach(() => {
  window.plausible = plausible;
});

afterEach(() => {
  delete window.plausible;
  localStorage.clear();
  plausible.mockReset();
});

describe("trackSignup", () => {
  it("records a signup once per user on this device", () => {
    trackSignup({ id: "user-1" });
    trackSignup({ id: "user-1" });
    trackSignup({ id: "guest-1", isAnonymous: true });

    expect(plausible.mock.calls).toEqual([
      ["Signup", { props: { guest: false } }],
      ["Signup", { props: { guest: true } }],
    ]);
  });

  it("keeps signup working if the analytics provider throws", () => {
    plausible.mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    expect(() => trackSignup({ id: "user-1" })).not.toThrow();
    expect(plausible).toHaveBeenCalledOnce();
  });

  it("stores nothing when analytics is not loaded", () => {
    delete window.plausible;

    trackSignup({ id: "user-1" });

    expect(localStorage.length).toBe(0);
  });
});

describe("trackFirstTask", () => {
  it("records the first task only after a signup on this device", () => {
    trackFirstTask();
    expect(plausible).not.toHaveBeenCalled();

    trackSignup({ id: "user-1" });
    plausible.mockClear();
    trackFirstTask();
    trackFirstTask();

    expect(plausible).toHaveBeenCalledExactlyOnceWith("First Task", undefined);
  });
});
