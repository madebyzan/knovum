import { getHTMLFromFragment } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import DOMPurify from "dompurify";

import type { TiptapJsonNode } from "../model/tiptap-document";
import { getCanvasTextSchema } from "./tiptap-schema";
import { formatWikiLinkDisplay } from "./tiptap-wikilink";

export interface WikiLinkHtmlResolver {
  readonly resolveById: (nodeId: string) => { readonly title: string } | undefined;
  readonly resolveByTitle: (title: string) => { readonly title: string } | undefined;
}

const htmlByContent = {
  note: new WeakMap<TiptapJsonNode, string>(),
  text: new WeakMap<TiptapJsonNode, string>(),
};
const ALLOWED_CANVAS_URI_REGEXP =
  /^(?:(?:(?:f|ht)tps?|asset|mailto|tel|callto|sms|cid|xmpp):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i;

function resolveWikiLinkHtml(baseHtml: string, resolver: WikiLinkHtmlResolver): string {
  if (typeof document === "undefined") return baseHtml;
  const template = document.createElement("template");
  template.innerHTML = baseHtml;
  for (const el of template.content.querySelectorAll('span[data-type="wiki-link"]')) {
    const targetNodeId = el.getAttribute("data-target-node-id");
    const targetTitle = el.getAttribute("data-target-title") ?? "";
    const alias = el.getAttribute("data-alias");
    const resolved = targetNodeId ? resolver.resolveById(targetNodeId) : resolver.resolveByTitle(targetTitle);
    const state = resolved ? "resolved" : targetNodeId ? "missing" : "unresolved";
    el.setAttribute("data-wikilink-state", state);
    el.textContent = formatWikiLinkDisplay({ targetTitle, alias }, resolved?.title ?? null);
    if (state !== "resolved") {
      el.removeAttribute("role");
      el.removeAttribute("tabindex");
    }
  }
  return template.innerHTML;
}

export function canvasTextHtml(
  content: TiptapJsonNode,
  kind: "note" | "text" = "text",
  wikiLinkResolver?: WikiLinkHtmlResolver,
) {
  let baseHtml = htmlByContent[kind].get(content);
  if (baseHtml === undefined) {
    const schema = getCanvasTextSchema(kind);
    baseHtml = DOMPurify.sanitize(getHTMLFromFragment(Node.fromJSON(schema, content).content, schema), {
      ALLOWED_URI_REGEXP: ALLOWED_CANVAS_URI_REGEXP,
    });
    htmlByContent[kind].set(content, baseHtml);
  }
  if (!wikiLinkResolver || !baseHtml.includes('data-type="wiki-link"')) return baseHtml;
  return resolveWikiLinkHtml(baseHtml, wikiLinkResolver);
}
