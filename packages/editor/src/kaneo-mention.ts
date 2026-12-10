import { mergeAttributes, Node } from "@tiptap/core";

// Inline atom node for an @mention of a workspace member. Stores the member id
// (used by the backend to fire a notification) and a display label, and
// round-trips through Markdown as `<kaneo-mention id label></kaneo-mention>`,
// mirroring the KaneoIssueLink extension.
export const KaneoMention = Node.create({
  name: "kaneoMention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (el) =>
          el.getAttribute("id") || el.getAttribute("data-id") || "",
        renderHTML: (attrs) => ({ "data-id": attrs.id }),
      },
      label: {
        default: "",
        // Older stored tags carry only an id and the display name as inner
        // text (e.g. `<kaneo-mention id="u1">Team member</kaneo-mention>`
        // from integration-adopted descriptions). Without this fallback the
        // label hydrates as "" and the mention renders as a bare "@", then
        // autosave serializes an empty label for good.
        parseHTML: (el) =>
          el.getAttribute("label") ||
          el.getAttribute("data-label") ||
          (el.textContent || "").replace(/^@/, "").trim(),
        renderHTML: (attrs) => ({ "data-label": attrs.label }),
      },
    };
  },

  parseHTML() {
    return [
      { tag: "kaneo-mention[id]" },
      { tag: "span[data-type='kaneo-mention']" },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-type": "kaneo-mention",
        class: "kaneo-mention",
      }),
      `@${node.attrs.label || ""}`,
    ];
  },

  renderText({ node }) {
    return `@${node.attrs.label || ""}`;
  },

  renderMarkdown(node: { attrs?: { id?: string; label?: string } }) {
    const id = String(node.attrs?.id || "");
    const label = String(node.attrs?.label || "");
    if (!id) return `@${label}`;
    // The label sits inside a double-quoted attribute, so escape it the same
    // way apps/mobile/src/lib/markdown.ts mentionTag does — otherwise a name
    // containing a quote (e.g. Bob "B" Smith) writes a broken tag on autosave
    // and the label is cut off the next time the description loads.
    const escaped = label
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    return `<kaneo-mention id="${id}" label="${escaped}"></kaneo-mention>`;
  },
});
