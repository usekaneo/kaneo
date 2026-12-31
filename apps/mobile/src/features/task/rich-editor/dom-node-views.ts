import {
  AttachmentCard,
  KaneoImage,
  KaneoIssueLink,
  KaneoTaskItem,
} from "@kaneo/editor";

import { instanceAssetUrl } from "@/lib/instance-asset";
import type { createEditorImages } from "./editor-images";

function resolve(serverUrl: string, src: string): string {
  if (!src || /^(https?:|data:|blob:)/i.test(src)) return src;
  return `${serverUrl.replace(/\/+$/, "")}/${src.replace(/^\/+/, "")}`;
}

function chip(label: string, href?: string | null) {
  const dom = document.createElement(href ? "a" : "span");
  if (href) dom.setAttribute("href", href);
  dom.className = "kaneo-chip";
  dom.contentEditable = "false";
  dom.textContent = label;
  return dom;
}

export function domNodeViews(
  serverUrl: string,
  attachmentLabel: string,
  loadImage: (uri: string, id: string) => Promise<string | null>,
  images: ReturnType<typeof createEditorImages>,
) {
  return {
    attachmentCard: AttachmentCard.extend({
      addNodeView() {
        return ({ node }) => {
          const label = String(node.attrs.filename || attachmentLabel);
          const url = resolve(serverUrl, String(node.attrs.url ?? ""));
          return { dom: chip(label, instanceAssetUrl(url, serverUrl)) };
        };
      },
    }),
    kaneoIssueLink: KaneoIssueLink.extend({
      addNodeView() {
        return ({ node }) => ({
          dom: chip(String(node.attrs.issueKey || node.attrs.url || "")),
        });
      },
    }),
    taskItem: KaneoTaskItem.extend({
      addNodeView() {
        return ({ node, getPos, editor }) => {
          const dom = document.createElement("li");
          const label = document.createElement("label");
          const checkbox = document.createElement("input");
          const content = document.createElement("div");
          dom.dataset.type = "taskItem";
          label.contentEditable = "false";
          checkbox.type = "checkbox";
          const sync = (checked: boolean) => {
            dom.dataset.checked = String(checked);
            checkbox.checked = checked;
          };
          sync(!!node.attrs.checked);
          checkbox.addEventListener("mousedown", (e) => e.preventDefault());
          checkbox.addEventListener("change", () => {
            const pos = typeof getPos === "function" ? getPos() : undefined;
            const current =
              typeof pos === "number" ? editor.state.doc.nodeAt(pos) : null;
            if (typeof pos !== "number" || !current) return;
            editor.view.dispatch(
              editor.state.tr.setNodeMarkup(pos, undefined, {
                ...current.attrs,
                checked: checkbox.checked,
              }),
            );
          });
          label.append(checkbox);
          dom.append(label, content);
          return {
            dom,
            contentDOM: content,
            update: (updated) => {
              if (updated.type !== node.type) return false;
              sync(!!updated.attrs.checked);
              return true;
            },
          };
        };
      },
    }),
    image: KaneoImage.extend({
      addNodeView() {
        return ({ node }) => {
          const dom = document.createElement("img");
          const src = resolve(serverUrl, String(node.attrs.src ?? ""));
          dom.alt = String(node.attrs.alt ?? "");
          dom.loading = "lazy";
          if (!instanceAssetUrl(src, serverUrl)) {
            dom.src = src;
            return { dom };
          }
          return {
            dom,
            destroy: images.observe(dom, (id) => loadImage(src, id)),
            // Rendering a temporary data URL must not alter the saved source.
            ignoreMutation: (mutation) => mutation.type === "attributes",
          };
        };
      },
    }),
  };
}
