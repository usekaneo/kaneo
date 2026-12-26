import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { useInstanceNameStore } from "@/store/instance-name";
import PageTitle from "./page-title";

describe("PageTitle", () => {
  beforeEach(() => {
    document.title = "Kaneo";
  });

  afterEach(() => {
    cleanup();
    useInstanceNameStore.setState({ instanceName: "Kaneo" });
  });

  it("uses the custom instance name and restores the fallback on unmount", () => {
    useInstanceNameStore.setState({ instanceName: "Acme" });
    const { rerender, unmount } = render(<PageTitle title={undefined} />);
    expect(document.title).toBe("Kaneo");
    rerender(<PageTitle title="Settings" />);
    expect(document.title).toBe("Settings | Acme");
    unmount();
    expect(document.title).toBe("Kaneo");
  });
});
