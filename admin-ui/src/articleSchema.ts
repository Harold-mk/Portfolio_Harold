import { Mark, Node, type NodeConfig } from "@tiptap/core";
import type { Decoration, ViewMutationRecord } from "@tiptap/pm/view";
import { DOMParser as Reader, DOMSerializer, type Node as Element, type NodeType, type Schema } from "@tiptap/pm/model";
import { UndoRedo } from "@tiptap/extensions";
import type { Block, BlockOf } from "./articles";
import { tidy } from "./formulas";

/**
 * Ce qu'un article peut contenir dans l'éditeur. Un texte collé ou relu ne garde que ces éléments : tout le reste devient des mots.
 * Le serveur contrôle encore ce qu'il reçoit (SEC-07).
 */

/** Les éléments qui se règlent avec des champs, et pas en écrivant dans la page. */
export type Widget = BlockOf<"PICTURES" | "FORMULA" | "CHART" | "TABLE">;
export const WIDGETS = { PICTURES: "pictures", FORMULA: "formula", CHART: "chart", TABLE: "table" } as const;

const SITE_PAGE = /^\/(?:fr|en)(?:\/[a-z0-9-]+)*(?:#[a-z0-9-]+)?$/;

/** « https:// », ou une page de ce site : la règle du serveur. */
export function isAddress(address: string): boolean {
  if (SITE_PAGE.test(address)) {
    return true;
  }
  try {
    const { protocol, username, password } = new URL(address);
    return protocol === "https:" && !username && !password && /^https:\/\//i.test(address);
  } catch {
    return false;
  }
}

// ---------- le texte ----------

const Bold = Mark.create({
  name: "bold",
  parseHTML: () => [{ tag: "strong" }, { tag: "b" }],
  renderHTML: () => ["strong", 0],
  addKeyboardShortcuts() {
    return { "Mod-b": () => this.editor.commands.toggleMark(this.name) };
  },
});
const Italic = Mark.create({
  name: "italic",
  parseHTML: () => [{ tag: "em" }, { tag: "i" }],
  renderHTML: () => ["em", 0],
  addKeyboardShortcuts() {
    return { "Mod-i": () => this.editor.commands.toggleMark(this.name) };
  },
});
const Link = Mark.create({
  name: "link",
  inclusive: false,
  addAttributes: () => ({ href: { default: "" } }),
  parseHTML: () => [{ tag: "a[href]", getAttrs: (link) => (isAddress(link.getAttribute("href") ?? "") ? { href: link.getAttribute("href") } : false) }],
  renderHTML: ({ mark }) => ["a", { href: mark.attrs.href }, 0],
});
const Definition = Mark.create({
  name: "definition",
  inclusive: false,
  addAttributes: () => ({ word: { default: "" }, note: { default: "" } }),
  parseHTML: () => [{ tag: "dfn[data-note]", getAttrs: (word) => ({ word: word.dataset.word ?? "", note: word.dataset.note ?? "" }) }],
  renderHTML: ({ mark }) => ["dfn", { "data-word": mark.attrs.word, "data-note": mark.attrs.note }, 0],
});
const Highlight = Mark.create({
  name: "highlight",
  inclusive: false,
  parseHTML: () => [{ tag: "mark" }],
  renderHTML: () => ["mark", 0],
});

/** Une formule dans une phrase. Son LaTeX peut être en cours de frappe : le dernier dessin juste reste affiché. */
const InlineFormula = Node.create({
  name: "inlineFormula",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ latex: { default: "" }, mathml: { default: "" } }),
  parseHTML: () => [{ tag: "math", getAttrs: (math) => ({ latex: math.getAttribute("data-latex") ?? "", mathml: tidy(math.outerHTML) }) }],
  renderHTML: ({ node }) => {
    // Un élément MathML ne sait pas refuser le curseur du texte : une enveloppe le fait pour lui.
    const wrapper = document.createElement("span");
    wrapper.dataset.inline = "";
    wrapper.innerHTML = tidy(node.attrs.mathml as string);
    const math = wrapper.firstElementChild;
    math?.setAttribute("data-latex", node.attrs.latex as string);
    if (!math) {
      wrapper.textContent = node.attrs.latex as string;
    }
    return wrapper;
  },
});

const ALL_MARKS = "bold italic link highlight definition";
/** Une note ne se place qu'à côté d'un paragraphe. */
const NO_DEFINITION = "bold italic link highlight";

/** Les mots gris d'un texte vide, donnés par articleGestures. Le bloc dessiné ici les porte sur son texte. */
function hint(text: HTMLElement, decorations: readonly Decoration[]): void {
  const words = decorations.map(({ spec }) => (spec as { hint?: string }).hint).find(Boolean);
  if (words) {
    text.dataset.vide = words;
  } else {
    delete text.dataset.vide;
  }
}

/** Ce qui change autour du texte ne regarde pas l'éditeur. */
const aroundText = (text: HTMLElement) => (mutation: ViewMutationRecord) =>
  mutation.type !== "selection" && (mutation.type === "attributes" || !text.contains(mutation.target));

/** Les mots expliqués d'un paragraphe, dans l'ordre, une fois chacun. */
function definitions(paragraph: Element): { word: string; note: string }[] {
  const found: { word: string; note: string }[] = [];
  paragraph.forEach((piece) => {
    const mark = piece.marks.find(({ type }) => type.name === "definition");
    const last = found.at(-1);
    if (mark && !(last?.word === mark.attrs.word && last?.note === mark.attrs.note)) {
      found.push({ word: mark.attrs.word as string, note: mark.attrs.note as string });
    }
  });
  return found;
}

const Paragraph = Node.create({
  name: "paragraph",
  group: "block",
  content: "inline*",
  marks: ALL_MARKS,
  priority: 1000,
  parseHTML: () => [{ tag: "p" }],
  renderHTML: () => ["p", 0],
  // Ses définitions s'écrivent à côté de lui, hors du texte.
  addNodeView: () => (view) => {
    const dom = document.createElement("div");
    const contentDOM = document.createElement("p");
    dom.append(contentDOM);
    let shown = "";
    const write = (node: Element) => {
      const notes = definitions(node);
      const key = JSON.stringify(notes);
      if (key === shown) {
        return;
      }
      shown = key;
      const beside = document.createElement("div");
      beside.className = "ad-definitions";
      beside.contentEditable = "false";
      beside.append(
        ...notes.map(({ word, note }) => {
          const line = document.createElement("p");
          line.className = "ad-definition";
          line.setAttribute("role", "note");
          const name = document.createElement("b");
          name.textContent = word;
          line.append(name, `\u00a0: ${note}`);
          return line;
        }),
      );
      dom.replaceChildren(contentDOM, ...(notes.length ? [beside] : []));
    };
    write(view.node);
    hint(contentDOM, view.decorations);
    return {
      dom,
      contentDOM,
      update: (node, decorations) => {
        if (node.type !== view.node.type) {
          return false;
        }
        write(node);
        hint(contentDOM, decorations);
        return true;
      },
      ignoreMutation: aroundText(contentDOM),
    };
  },
});

/** Un bloc de texte sans mise en forme. */
const plainText = (name: string, tag: string): Partial<NodeConfig> => ({
  name,
  group: "block",
  content: "text*",
  marks: "",
  defining: true,
  parseHTML: () => [{ tag }],
  renderHTML: () => [tag, 0],
});
const Heading = Node.create({ ...plainText("heading", "h2"), parseHTML: () => [{ tag: "h1" }, { tag: "h2" }] });
const Subheading = Node.create({ ...plainText("subheading", "h3"), parseHTML: () => [{ tag: "h3" }, { tag: "h4" }] });

/** Ce que fait un bouton rangé sous un bloc. Il ne prend pas la place du curseur. */
function gesture(label: string, action: () => void): HTMLElement {
  const place = document.createElement("div");
  place.className = "ad-sous-bloc";
  place.contentEditable = "false";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ad-action";
  button.textContent = label;
  button.addEventListener("click", action);
  place.append(button);
  return place;
}

const List = Node.create({
  name: "list",
  group: "block",
  content: "point+",
  defining: true,
  addAttributes: () => ({ numbered: { default: false } }),
  parseHTML: () => [
    { tag: "ul", attrs: { numbered: false } },
    { tag: "ol", attrs: { numbered: true } },
  ],
  renderHTML: ({ node }) => [node.attrs.numbered ? "ol" : "ul", 0],
  addNodeView:
    () =>
    ({ node, getPos, view }) => {
      const { numbered } = node.attrs as { numbered: boolean };
      const dom = document.createElement("div");
      const contentDOM = document.createElement(numbered ? "ol" : "ul");
      contentDOM.className = "ad-points";
      contentDOM.setAttribute("role", "list");
      dom.append(
        contentDOM,
        gesture(numbered ? "Passer aux tirets" : "Passer aux numéros", () => {
          view.dispatch(view.state.tr.setNodeAttribute(getPos()!, "numbered", !numbered));
          view.focus();
        }),
      );
      return {
        dom,
        contentDOM,
        // Des tirets aux numéros, la liste se redessine.
        update: (next) => next.type === node.type && next.attrs.numbered === numbered,
        ignoreMutation: aroundText(contentDOM),
        stopEvent: (event) => !contentDOM.contains(event.target as HTMLElement),
      };
    },
});
const Point = Node.create({
  name: "point",
  content: "inline*",
  marks: NO_DEFINITION,
  defining: true,
  parseHTML: () => [{ tag: "li" }],
  renderHTML: () => ["li", 0],
});

const Quote = Node.create({
  name: "quote",
  group: "block",
  content: "quoteWords quoteAuthor",
  isolating: true,
  parseHTML: () => [{ tag: "blockquote[data-quote]" }],
  renderHTML: () => ["blockquote", { class: "ad-citation", "data-quote": "" }, 0],
});
const QuoteWords = Node.create({
  name: "quoteWords",
  content: "inline*",
  marks: NO_DEFINITION,
  parseHTML: () => [{ tag: "p[data-words]" }],
  renderHTML: () => ["p", { "data-words": "" }, 0],
});
const QuoteAuthor = Node.create({
  name: "quoteAuthor",
  content: "text*",
  marks: "",
  parseHTML: () => [{ tag: "p[data-author]" }],
  renderHTML: () => ["p", { class: "ad-auteur", "data-author": "" }, 0],
});

const Code = Node.create({
  name: "code",
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  isolating: true,
  addAttributes: () => ({ language: { default: "" } }),
  parseHTML: () => [{ tag: "pre", preserveWhitespace: "full" }],
  renderHTML: () => ["pre", ["code", 0]],
  addNodeView:
    () =>
    ({ node, getPos, view, decorations }) => {
      const dom = document.createElement("div");
      const box = document.createElement("div");
      box.className = "ad-code";
      const language = document.createElement("input");
      language.setAttribute("aria-label", "Langage");
      language.placeholder = "Langage, facultatif";
      language.spellcheck = false;
      language.value = node.attrs.language as string;
      language.addEventListener("input", () => view.dispatch(view.state.tr.setNodeAttribute(getPos()!, "language", language.value)));
      language.addEventListener("keydown", (event) => event.key === "Enter" && event.preventDefault());
      const head = document.createElement("div");
      head.className = "ad-code-tete";
      head.contentEditable = "false";
      head.append(language);
      const contentDOM = document.createElement("pre");
      contentDOM.spellcheck = false;
      box.append(head, contentDOM);
      dom.append(box);
      hint(contentDOM, decorations);
      return {
        dom,
        contentDOM,
        update: (next, around) => {
          if (next.type !== node.type) {
            return false;
          }
          if (language.value !== next.attrs.language) {
            language.value = next.attrs.language as string;
          }
          hint(contentDOM, around);
          return true;
        },
        ignoreMutation: aroundText(contentDOM),
        stopEvent: (event) => !contentDOM.contains(event.target as HTMLElement),
      };
    },
});

/** « Ce qu'il faut retenir » : un seul par article, toujours à la fin (choix 9). */
const Takeaways = Node.create({
  name: "takeaways",
  content: "takeaway+",
  isolating: true,
  parseHTML: () => [{ tag: "div[data-takeaways]" }],
  renderHTML: () => ["div", { "data-takeaways": "" }, 0],
  addNodeView: () => () => {
    const dom = document.createElement("div");
    const title = document.createElement("h2");
    title.contentEditable = "false";
    title.textContent = "Ce qu’il faut retenir";
    const contentDOM = document.createElement("ol");
    contentDOM.className = "ad-retenir";
    contentDOM.setAttribute("role", "list");
    dom.append(title, contentDOM);
    return { dom, contentDOM, ignoreMutation: aroundText(contentDOM) };
  },
});
const Takeaway = Node.create({
  name: "takeaway",
  content: "inline*",
  marks: NO_DEFINITION,
  parseHTML: () => [{ tag: "p[data-takeaway]" }],
  renderHTML: () => ["li", 0],
});

// ---------- les éléments réglés avec des champs ----------

/** Un élément copié reste dans la mémoire de cette page. Le presse-papiers n'en porte que le numéro : rien d'inconnu ne revient par lui. */
const copies = new Map<string, Block>();
const page = Math.random().toString(36).slice(2);

const widget = (name: string): Partial<NodeConfig> => ({
  name,
  group: "block",
  atom: true,
  addAttributes: () => ({ data: { default: null } }),
  parseHTML: () => [{ tag: `div[data-copy="${name}"]`, getAttrs: (copy) => (copies.has(copy.id) ? { data: copies.get(copy.id) } : false) }],
  renderHTML: ({ node }) => {
    const id = `${page}-${copies.size}`;
    copies.set(id, node.attrs.data as Block);
    return ["div", { "data-copy": name, id }];
  },
});

/** Ces éléments s'affichent avec React. Leur dessin est donné par l'éditeur. */
export type WidgetViews = Record<(typeof WIDGETS)[keyof typeof WIDGETS], NonNullable<NodeConfig["addNodeView"]>>;

export const articleNodes = (views: WidgetViews) => [
  ...Object.values(WIDGETS).map((name) => Node.create({ ...widget(name), addNodeView: views[name] })),
  // Une page a au moins un bloc, et « À retenir » la ferme.
  Node.create({ name: "doc", topNode: true, content: "block+ takeaways?" }),
  Node.create({ name: "text", group: "inline" }),
  Paragraph,
  Heading,
  Subheading,
  List,
  Point,
  Quote,
  QuoteWords,
  QuoteAuthor,
  Code,
  Takeaways,
  Takeaway,
  InlineFormula,
  // Du dehors vers le dedans.
  Link,
  Definition,
  Highlight,
  Bold,
  Italic,
  UndoRedo,
];

// ---------- du serveur à l'éditeur, et retour ----------

/** Une phrase du serveur, relue par le schéma : une balise inconnue n'y entre pas. */
function sentence(schema: Schema, html: string, type: NodeType): Element {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  return Reader.fromSchema(schema).parse(body, { topNode: type.create(), preserveWhitespace: true });
}

function toNode(schema: Schema, block: Block): Element {
  const type = (name: string) => schema.nodes[name]!;
  const words = (text: string) => (text ? schema.text(text) : null);
  switch (block.kind) {
    case "PARAGRAPH":
      return sentence(schema, block.html, type("paragraph"));
    case "HEADING":
      return type("heading").create(null, words(block.text));
    case "SUBHEADING":
      return type("subheading").create(null, words(block.text));
    case "LIST":
      return type("list").create({ numbered: block.numbered }, (block.items.length ? block.items : [""]).map((item) => sentence(schema, item, type("point"))));
    case "QUOTE":
      return type("quote").create(null, [sentence(schema, block.html, type("quoteWords")), type("quoteAuthor").create(null, words(block.author))]);
    case "CODE":
      return type("code").create({ language: block.language }, words(block.text));
    case "TAKEAWAYS":
      return type("takeaways").create(null, (block.items.length ? block.items : [""]).map((item) => sentence(schema, item, type("takeaway"))));
    default:
      return type(WIDGETS[block.kind]).create({ data: block });
  }
}

export function toDocument(schema: Schema, blocks: Block[]): Element {
  const nodes = blocks.map((block) => toNode(schema, block));
  // Un article sans texte commence par un paragraphe vide.
  if (!nodes.length || nodes[0]!.type.name === "takeaways") {
    nodes.unshift(schema.nodes.paragraph!.create());
  }
  return schema.nodes.doc!.create(null, nodes);
}

function html(node: Element): string {
  const page = document.implementation.createHTMLDocument();
  const line = page.createElement("div");
  line.append(DOMSerializer.fromSchema(node.type.schema).serializeFragment(node.content, { document: page }));
  line.querySelectorAll("[data-inline]").forEach((formula) => formula.replaceWith(...formula.childNodes));
  return line.innerHTML;
}

const lines = (node: Element) => {
  const items: string[] = [];
  node.forEach((item) => void items.push(html(item)));
  return items;
};

export function toBlocks(document: Element): Block[] {
  const blocks: Block[] = [];
  document.forEach((node) => {
    switch (node.type.name) {
      case "paragraph":
        blocks.push({ kind: "PARAGRAPH", html: html(node) });
        break;
      case "heading":
      case "subheading":
        blocks.push({ kind: node.type.name === "heading" ? "HEADING" : "SUBHEADING", text: node.textContent });
        break;
      case "list":
        blocks.push({ kind: "LIST", numbered: node.attrs.numbered as boolean, items: lines(node) });
        break;
      case "quote":
        blocks.push({ kind: "QUOTE", html: html(node.child(0)), author: node.child(1).textContent });
        break;
      case "code":
        blocks.push({ kind: "CODE", language: node.attrs.language as string, text: node.textContent });
        break;
      case "takeaways":
        blocks.push({ kind: "TAKEAWAYS", items: lines(node) });
        break;
      default:
        blocks.push(node.attrs.data as Block);
    }
  });
  return blocks;
}
