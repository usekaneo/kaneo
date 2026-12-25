import { cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import MentionList, { type MentionListRef } from "./mention-list";

afterEach(cleanup);

it("does not accept a mention when Enter confirms unfinished input", () => {
  const command = vi.fn();
  const ref = createRef<MentionListRef>();
  const item = { id: "1", label: "Andy" };
  render(<MentionList ref={ref} items={[item]} command={command} />);
  const enter = (isComposing: boolean) =>
    ref.current?.onKeyDown({
      event: new KeyboardEvent("keydown", { key: "Enter", isComposing }),
    });
  expect(enter(true)).toBe(false);
  expect(command).not.toHaveBeenCalled();
  expect(enter(false)).toBe(true);
  expect(command).toHaveBeenCalledExactlyOnceWith(item);
});
