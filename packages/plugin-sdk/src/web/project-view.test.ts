import { expect, it } from "vite-plus/test";
import { useProjectView } from "./hooks.js";

it("explains that useProjectView only works inside Kaneo", () => {
  expect(() => useProjectView()).toThrow(
    "@kaneo/plugin-sdk/web only works inside Kaneo's web app",
  );
});
