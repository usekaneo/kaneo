// Node runs this file directly, so use only syntax it can strip.
import { parentPort } from "node:worker_threads";
import babel from "@rolldown/plugin-babel";
import { reactCompilerPreset } from "@vitejs/plugin-react";
import type { TransformReply, TransformRequest } from "./transform-messages.ts";

type Hook = (...args: unknown[]) => unknown;
type BabelPlugin = {
  configResolved: Hook;
  applyToEnvironment: Hook;
  transform: { handler: Hook };
};

const plugin = (await babel({
  presets: [reactCompilerPreset()],
})) as unknown as BabelPlugin;
const client = { name: "client", config: { consumer: "client" } };
// Run the plugin's own hooks so options match an in-process build exactly.
plugin.configResolved({});
plugin.applyToEnvironment(client);
const { handler } = plugin.transform;

/** Carries the arguments of Rollup's `this.error` back to the main thread. */
class ReportedError extends Error {
  readonly report: Record<string, unknown>;

  constructor(report: Record<string, unknown>) {
    super(String(report.message));
    this.report = report;
  }
}

const context = {
  environment: client,
  error({ message, loc, pos, pluginCode }: Record<string, unknown>) {
    throw new ReportedError({ message, loc, pos, pluginCode });
  },
};

async function transform(request: TransformRequest): Promise<TransformReply> {
  const { key, code, id, moduleType } = request;
  try {
    const result = await Reflect.apply(handler, context, [
      code,
      id,
      { moduleType },
    ]);
    return { key, result: result as TransformReply["result"] };
  } catch (error) {
    return {
      key,
      error:
        error instanceof ReportedError
          ? error.report
          : { message: error instanceof Error ? error.stack : String(error) },
    };
  }
}

parentPort?.on("message", async (request: TransformRequest) => {
  parentPort?.postMessage(await transform(request));
});
