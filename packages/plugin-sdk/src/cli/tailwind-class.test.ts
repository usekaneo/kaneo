import { describe, expect, it } from "vite-plus/test";
import { isTailwindClass } from "./tailwind-class.js";

describe("isTailwindClass", () => {
  it("recognizes common Tailwind utilities", () => {
    for (const name of [
      "-mt-1",
      "w-1/2",
      "z-[1]",
      "text-sm",
      "items-center",
      "border-sidebar-accent-foreground",
      "bg-red-500",
      "bg-[#fafafa]/50",
      "bg-(--brand)",
      "border-[color:var(--border)]",
      "flex!",
      "!flex",
    ]) {
      expect(isTailwindClass(name), name).toBe(true);
    }
  });

  it("recognizes utilities behind Tailwind variants", () => {
    for (const name of [
      "data-[state=open]:flex",
      "[&_svg]:size-4",
      "@md:flex",
      "md:hover:flex",
    ]) {
      expect(isTailwindClass(name), name).toBe(true);
    }
  });

  it("accepts prefixed Tailwind classes and namespaced class names", () => {
    for (const name of [
      "gantt:[&_[data-slot=input]]:pl-8",
      "dark:hover:ktp-row",
      "col-header",
      "text-primary-heading",
    ]) {
      expect(isTailwindClass(name), name).toBe(false);
    }
  });
});
