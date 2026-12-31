import babel from "@rolldown/plugin-babel";
import { reactCompilerPreset } from "@vitejs/plugin-react";
import type { Plugin } from "vite-plus";
import { createTransformPool, type TransformPool } from "./transform-pool";

type BabelTransform = {
  handler: (
    this: { error: (report: Record<string, unknown>) => never },
    code: string,
    id: string,
    options?: { moduleType?: string },
  ) => Promise<unknown>;
};

/**
 * React Compiler through Babel. Babel is single-threaded and took most of a
 * production build, so builds hand each file to a worker instead.
 */
export async function reactCompiler(): Promise<Plugin[]> {
  const plugin = (await babel({
    presets: [reactCompilerPreset()],
  })) as Plugin;
  const transform = plugin.transform as unknown as BabelTransform;
  let pool: TransformPool | undefined;

  const workers: Plugin = {
    name: "kaneo-react-compiler-workers",
    apply: "build",
    configResolved() {
      transform.handler = async function (code, id, options) {
        pool ??= createTransformPool();
        const moduleType = options?.moduleType;
        const { result, error } = await pool.run({ code, id, moduleType });
        if (error) this.error(error);
        return result;
      };
    },
    async buildEnd() {
      await pool?.close();
      pool = undefined;
    },
  };
  return [plugin, workers];
}
