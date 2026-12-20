import { main } from "../main.js";
import { processEnvironment } from "../services/cli-environment.js";
import { devEnvironment, devSettings } from "./dev-environment.js";

const { apiUrl, configPath, repoConfigPath } = devSettings(import.meta.url);
main(process.argv.slice(2), {
  ...processEnvironment(),
  env: devEnvironment(process.env, configPath, apiUrl),
  repoConfigPath,
  loginCommand: "pnpm --filter @kaneo/cli dev login",
});
