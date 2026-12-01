export const MENTION_LIST_MAX_HEIGHT = 256;
const CARET_GAP = 4;
const VIEWPORT_MARGIN = 8;

type CaretRect = Pick<DOMRect, "top" | "bottom" | "left">;

export type MentionPopupPlacement = {
  top: number | null;
  bottom: number | null;
  left: number;
  maxHeight: number;
};

// Opens below the caret unless the full list would not fit there and there is
// more room above. Anchoring the flipped popup by its bottom edge keeps it next
// to the caret without measuring the list, whose height changes while typing.
export function getMentionPopupPlacement(
  caret: CaretRect,
  viewportHeight: number,
): MentionPopupPlacement {
  const spaceBelow =
    viewportHeight - caret.bottom - CARET_GAP - VIEWPORT_MARGIN;
  const spaceAbove = caret.top - CARET_GAP - VIEWPORT_MARGIN;

  if (spaceBelow >= MENTION_LIST_MAX_HEIGHT || spaceBelow >= spaceAbove) {
    return {
      top: caret.bottom + CARET_GAP,
      bottom: null,
      left: caret.left,
      maxHeight: Math.min(MENTION_LIST_MAX_HEIGHT, spaceBelow),
    };
  }

  return {
    top: null,
    bottom: viewportHeight - caret.top + CARET_GAP,
    left: caret.left,
    maxHeight: Math.min(MENTION_LIST_MAX_HEIGHT, spaceAbove),
  };
}
