import { describe, expect, it } from "vite-plus/test";
import {
  getMentionPopupPlacement,
  MENTION_LIST_MAX_HEIGHT,
} from "./mention-popup-placement";

const caretAt = (top: number) => ({ top, bottom: top + 20, left: 120 });

describe("getMentionPopupPlacement", () => {
  it("opens below the caret when the full list fits", () => {
    expect(getMentionPopupPlacement(caretAt(100), 900)).toEqual({
      top: 124,
      bottom: null,
      left: 120,
      maxHeight: MENTION_LIST_MAX_HEIGHT,
    });
  });

  it("flips above the caret near the bottom of the viewport", () => {
    expect(getMentionPopupPlacement(caretAt(600), 700)).toEqual({
      top: null,
      bottom: 104,
      left: 120,
      maxHeight: MENTION_LIST_MAX_HEIGHT,
    });
  });

  it("shrinks the list on the roomier side when neither side fits it", () => {
    expect(getMentionPopupPlacement(caretAt(240), 400)).toEqual({
      top: null,
      bottom: 164,
      left: 120,
      maxHeight: 228,
    });
    expect(getMentionPopupPlacement(caretAt(120), 400)).toEqual({
      top: 144,
      bottom: null,
      left: 120,
      maxHeight: 248,
    });
  });
});
