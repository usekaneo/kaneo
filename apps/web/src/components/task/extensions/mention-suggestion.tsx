import { shift, size } from "@floating-ui/dom";
import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion, { type SuggestionOptions } from "@tiptap/suggestion";
import MentionList, {
  type MentionListRef,
  type MentionMember,
} from "./mention-list";

type MentionSuggestionOptions = {
  getMembers: () => MentionMember[];
};

// Adds an @-triggered autocomplete of workspace members to an editor. On select
// it inserts a `kaneoMention` node (which round-trips through Markdown). Built on
// @tiptap/suggestion so it stays self-contained and does not touch the editor's
// own keyboard/menu handling.
export const MentionSuggestion = Extension.create<MentionSuggestionOptions>({
  name: "kaneoMentionSuggestion",

  addOptions() {
    return { getMembers: () => [] };
  },

  addProseMirrorPlugins() {
    const getMembers = this.options.getMembers;

    const suggestion: Omit<SuggestionOptions, "editor"> = {
      char: "@",
      pluginKey: new PluginKey("kaneoMentionSuggestion"),
      allowSpaces: false,
      floatingUi: {
        middleware: [
          shift({ padding: 4 }),
          size({
            padding: 4,
            apply({ elements, availableHeight, availableWidth }) {
              // The list can mount after the popup when matches arrive.
              const { style } = elements.floating;
              style.setProperty(
                "--mention-max-height",
                `${Math.max(0, availableHeight)}px`,
              );
              style.setProperty(
                "--mention-max-width",
                `${Math.max(0, availableWidth)}px`,
              );
            },
          }),
        ],
      },
      items: ({ query }) => {
        const q = query.toLowerCase();
        return getMembers()
          .filter((m) => m.label?.toLowerCase().includes(q))
          .slice(0, 8);
      },
      command: ({ editor, range, props }) => {
        const member = props as unknown as MentionMember;
        editor
          .chain()
          .focus()
          .insertContentAt(range, [
            {
              type: "kaneoMention",
              attrs: { id: member.id, label: member.label },
            },
            { type: "text", text: " " },
          ])
          .run();
      },
      render: () => {
        let component: ReactRenderer<MentionListRef> | null = null;
        let unmount: (() => void) | null = null;

        return {
          onStart: (props) => {
            component = new ReactRenderer(MentionList, {
              props,
              editor: props.editor,
            });
            const popup = document.createElement("div");
            popup.className = "kaneo-mention-popup";
            popup.appendChild(component.element);
            // Flips above the caret when the list does not fit below, and keeps
            // it anchored while the editor scrolls or the window resizes.
            unmount = props.mount(popup);
          },
          onUpdate: (props) => {
            component?.updateProps(props);
          },
          onKeyDown: (props) => {
            if (props.event.key === "Escape") return false;
            return component?.ref?.onKeyDown(props) ?? false;
          },
          onExit: () => {
            unmount?.();
            unmount = null;
            component?.destroy();
            component = null;
          },
        };
      },
    };

    return [Suggestion({ editor: this.editor, ...suggestion })];
  },
});
