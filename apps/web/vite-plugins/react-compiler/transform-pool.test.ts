// @vitest-environment node
import { afterAll, describe, expect, it } from "vite-plus/test";
import { createTransformPool } from "./transform-pool";

const pool = createTransformPool(2);
const component = (name: string) => `
import { useState } from "react";
export function ${name}({ label }: { label: string }) {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>{label}{count}</button>;
}`;

afterAll(() => pool.close());

describe("createTransformPool", () => {
  it("compiles files concurrently and answers each request with its own file", async () => {
    const names = ["First", "Second", "Third", "Fourth"];
    const replies = await Promise.all(
      names.map((name) =>
        pool.run({
          code: component(name),
          id: `/src/${name}.tsx`,
          moduleType: "tsx",
        }),
      ),
    );
    for (const [index, { result, error }] of replies.entries()) {
      expect(error).toBeUndefined();
      expect(result?.code).toContain(`function ${names[index]}(`);
      expect(result?.code).toContain("react/compiler-runtime");
    }
  });

  it("reports syntax errors with their location", async () => {
    const { result, error } = await pool.run({
      code: "export const Broken = <",
      id: "/src/broken.tsx",
      moduleType: "tsx",
    });
    expect(result).toBeUndefined();
    expect(error?.message).toContain("[BabelError]");
    expect(error?.loc).toMatchObject({ line: 1 });
  });

  it("rejects instead of waiting once a worker has exited", async () => {
    const closed = createTransformPool(1);
    await closed.close();
    await expect(closed.run({ code: "", id: "/src/late.tsx" })).rejects.toThrow(
      "exited",
    );
  });
});
