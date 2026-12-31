import { describe, expect, it } from "vite-plus/test";
import { renderInlineDeclaration } from "./inline-declaration.js";
import { readProbedTypes } from "./type-probe.js";

describe("renderInlineDeclaration", () => {
  it("inlines optional structured input and resolved output from the type probe", () => {
    const input = `{
      mode?: "a;b" | \`x\${string}\`;
      run?: ((value: number) => void) | undefined;
      list?: Array<{ id: string; }>;
    }`;
    const types = readProbedTypes(`export declare const input: ${input};
export declare const output: { mode: string; };
export declare const optional: true;`);
    expect(types).not.toBeNull();
    const declaration = renderInlineDeclaration(types!);
    expect(declaration).toContain(`type Options = ${input};`);
    expect(declaration).toContain("type ResolvedOptions = { mode: string; };");
    expect(declaration).toContain(
      "declare const plugin: (options?: Options) => PluginDescriptor;",
    );
    expect(declaration).not.toMatch(/\bimport\b/);
  });

  it("rejects a type probe missing its output declaration", () => {
    expect(
      readProbedTypes(
        "export declare const input: never; export declare const optional: true;",
      ),
    ).toBeNull();
  });

  it("requires options and maps plugins without options to undefined", () => {
    expect(
      renderInlineDeclaration({
        input: "{ token: string; }",
        output: "{ token: string; }",
        optional: false,
      }),
    ).toContain("(options: Options)");
    expect(
      renderInlineDeclaration({
        input: "never",
        output: "never",
        optional: true,
      }),
    ).toContain("type Options = undefined;");
  });
});
