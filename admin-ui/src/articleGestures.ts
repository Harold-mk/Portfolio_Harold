import { type Editor, Extension } from "@tiptap/core";
import type { Node as Element } from "@tiptap/pm/model";
import { type EditorState, NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Block } from "./articles";
import { toDocument } from "./articleSchema";
import { formulaTerms } from "./formulas";

/** Les gestes de l'éditeur d'un article : le bloc en cours, le menu « + », les touches et le collage. */

interface Places {
  /** Le bloc où Harold travaille. */
  active: number | null;
  /** L'élément dont les réglages sont ouverts. Un seul à la fois. */
  open: number | null;
}

const places = new PluginKey<Places>("places");

/** Où s'affichent les réglages d'une formule écrite dans une phrase : juste sous son bloc. */
export const inlinePanel = document.createElement("div");

export const placesOf = (state: EditorState): Places => places.getState(state) ?? { active: null, open: null };

/** Le début du bloc qui contient cette place. */
function topOf(document: Element, position: number): number | null {
  const place = document.resolve(Math.min(position, document.content.size));
  if (place.depth) {
    return place.before(1);
  }
  return place.nodeAfter ? position : place.nodeBefore ? position - place.nodeBefore.nodeSize : null;
}

export function mark(editor: Editor, change: Partial<Places>): void {
  const known = placesOf(editor.state);
  if (Object.entries(change).some(([name, value]) => known[name as keyof Places] !== value)) {
    editor.view.dispatch(editor.state.tr.setMeta(places, change).setMeta("addToHistory", false));
  }
}

const HINTS: Record<string, string> = {
  paragraph: "Écrire ici",
  heading: "Titre",
  subheading: "Sous-titre",
  point: "Une ligne",
  quoteWords: "Les mots cités",
  quoteAuthor: "Auteur, facultatif",
  code: "Coller ou écrire du code",
  takeaway: "Une idée à garder",
};

/** Le bloc en cours, l'élément ouvert, et les mots gris d'un texte vide. */
function decorations({ doc }: EditorState, { active, open }: Places): DecorationSet {
  const found: Decoration[] = [];
  doc.descendants((node, position, parent) => {
    const isTop = parent === doc;
    const classes = isTop ? `ad-bloc ad-bloc--${node.type.name}${position === active ? " ad-actif" : ""}` : "";
    const hint = node.isTextblock && !node.content.size ? (node.type.name === "paragraph" && doc.childCount === 1 ? "Écrivez, ou ajoutez un élément avec +" : HINTS[node.type.name]) : "";
    if (classes || hint) {
      const isDrawnApart = ["paragraph", "code"].includes(node.type.name);
      const attributes = { ...(classes && { class: classes }), ...(hint && !isDrawnApart && { "data-vide": hint }) };
      found.push(Decoration.node(position, position + node.nodeSize, attributes, { open: position === open, hint }));
    }
    return !node.isTextblock;
  });
  if (open !== null && doc.nodeAt(open)?.type.name === "inlineFormula") {
    found.push(Decoration.node(open, open + 1, { class: "ad-ouverte" }));
    found.push(Decoration.widget(doc.resolve(open).after(1), inlinePanel, { side: -1, key: "inline", stopEvent: () => true, ignoreSelection: true }));
  }
  return DecorationSet.create(doc, found);
}

const placesPlugin = new Plugin<Places>({
  key: places,
  state: {
    init: () => ({ active: null, open: null }),
    apply: (change, known, _before, { doc, selection }) => {
      const follow = (position: number | null) => {
        const moved = position === null ? null : change.mapping.mapResult(position);
        return moved && !moved.deletedAfter ? moved.pos : null;
      };
      const active = change.selectionSet ? topOf(doc, selection.from) : follow(known.active);
      return { active, open: follow(known.open), ...(change.getMeta(places) as Partial<Places> | undefined) };
    },
  },
  props: {
    decorations: (state) => decorations(state, placesOf(state)),
    // Un clic sur une formule dans une phrase ouvre ses réglages.
    handleClickOn: (view, _position, node, at) => {
      if (node.type.name === "inlineFormula") {
        view.dispatch(view.state.tr.setMeta(places, { open: at }).setMeta("addToHistory", false));
        return true;
      }
      return false;
    },
    // Une lettre tapée sur un élément choisi ne le remplace pas.
    handleKeyPress: (view) => view.state.selection instanceof NodeSelection,
    handleDOMEvents: {
      // Un champ d'un tableau ou d'un graphique prend le curseur : son bloc devient le bloc en cours.
      focusin: (view, event) => {
        const target = event.target as HTMLElement;
        const block = target === view.dom ? null : [...view.dom.children].find((child) => child.contains(target));
        const known = placesOf(view.state);
        const active = block === inlinePanel ? known.active : block ? topOf(view.state.doc, view.posAtDOM(block, 0)) : null;
        if (active !== null && known.active !== active) {
          view.dispatch(view.state.tr.setMeta(places, { active }).setMeta("addToHistory", false));
        }
        return false;
      },
      // Seuls les mots et les paragraphes d'un texte venu d'ailleurs sont gardés : le reste n'est même pas lu. Un passage de l'article
      // garde ses mises en forme, et un code ses espaces.
      paste: (view, event) => {
        const clipboard = event.clipboardData;
        const isField = event.target instanceof HTMLElement && Boolean(event.target.closest("input, textarea"));
        if (!clipboard || isField || view.state.selection.$from.parent.type.spec.code || / data-pm-slice=/.test(clipboard.getData("text/html"))) {
          return false;
        }
        event.preventDefault();
        // Les lignes vides du début et de la fin ne deviennent pas des paragraphes.
        const text = clipboard.getData("text/plain").replaceAll("\t", " ").replace(/^\s*\n/, "");
        const words = text.trimEnd();
        if (words.trim()) {
          view.pasteText(text.slice(words.length).includes("\n") ? words : text);
        }
        return true;
      },
    },
    // Un fichier ou une page glissés ici n'entrent pas. Une image se choisit avec « + ».
    handleDrop: (_view, _event, _slice, moved) => !moved,
  },
});

// ---------- les blocs ----------

export type Kind = Block["kind"];

/** Une nouvelle formule montre par l'exemple où vont les mots. Un signe compte pour un terme sans mots. */
const EXAMPLE = "y = f(x) + \\epsilon";
const EXAMPLE_LABELS = ["ce que l’on prédit", "", "le modèle", "", "ce qu’il ignore"];

const NEW: Record<Kind, () => Block> = {
  PARAGRAPH: () => ({ kind: "PARAGRAPH", html: "" }),
  HEADING: () => ({ kind: "HEADING", text: "" }),
  SUBHEADING: () => ({ kind: "SUBHEADING", text: "" }),
  LIST: () => ({ kind: "LIST", numbered: false, items: [""] }),
  QUOTE: () => ({ kind: "QUOTE", html: "", author: "" }),
  PICTURES: () => ({ kind: "PICTURES", pictures: [], caption: "" }),
  FORMULA: () => ({ kind: "FORMULA", latex: EXAMPLE, terms: formulaTerms(EXAMPLE, EXAMPLE_LABELS) ?? [], key: -1, spoken: "" }),
  CHART: () => ({
    kind: "CHART",
    title: "",
    axis: "",
    marks: ["1", "2", "3", "4", "5"],
    curves: [{ name: "Courbe", values: [1, 3, 2, 5, 4] }],
    key: 0,
    caption: "",
    spoken: "",
  }),
  TABLE: () => ({ kind: "TABLE", rows: [["", "", ""], ["", "", ""], ["", "", ""]], caption: "" }),
  CODE: () => ({ kind: "CODE", language: "", text: "" }),
  TAKEAWAYS: () => ({ kind: "TAKEAWAYS", items: [""] }),
};

const isBlank = (node: Element | null | undefined) => node?.type.name === "paragraph" && !node.content.size;

/** Place le curseur au premier endroit où écrire dans ce bloc, ou choisit l'élément entier. */
function enter(change: Transaction, position: number): Transaction {
  const node = change.doc.nodeAt(position);
  if (!node) {
    return change;
  }
  return change.setSelection(node.isAtom ? NodeSelection.create(change.doc, position) : Selection.near(change.doc.resolve(position + 1)));
}

/** Ajoute un élément sous le bloc choisi. Un paragraphe vide lui laisse sa place, et un paragraphe suit toujours. */
export function insertBlock(editor: Editor, kind: Kind, beside: number, block: Block = NEW[kind]()): void {
  const { state, view, schema } = editor;
  const last = state.doc.lastChild!;
  const closing = last.type.name === "takeaways" ? last : null;
  if (kind === "TAKEAWAYS" && closing) {
    // Il n'y en a qu'un : le menu mène à celui qui existe.
    view.dispatch(enter(state.tr, state.doc.content.size - closing.nodeSize).scrollIntoView());
    view.focus();
    return;
  }
  const document = toDocument(schema, [block]);
  // Seul, « À retenir » a reçu un paragraphe devant lui.
  const added = document.lastChild!;
  const here = state.doc.nodeAt(beside);
  const change = state.tr;
  let at = beside;
  if (kind === "TAKEAWAYS") {
    at = state.doc.content.size;
    change.insert(at, added);
  } else if (isBlank(here) && kind !== "PARAGRAPH") {
    change.replaceWith(beside, beside + here!.nodeSize, added);
  } else {
    at = here === closing ? beside : beside + (here?.nodeSize ?? 0);
    change.insert(at, added);
  }
  const after = at + added.nodeSize;
  if (kind !== "TAKEAWAYS" && kind !== "PARAGRAPH" && (after >= change.doc.content.size || change.doc.nodeAt(after)?.type.name === "takeaways")) {
    change.insert(after, schema.nodes.paragraph!.create());
  }
  enter(change, at);
  if (kind === "FORMULA" || kind === "CHART") {
    change.setMeta(places, { active: at, open: at });
  }
  view.dispatch(change.scrollIntoView());
  view.focus();
  if (kind === "TABLE") {
    // Le curseur attend dans la première case, quand le tableau est dessiné.
    setTimeout(() => focusInside(editor, at));
  }
}

/** Les gestes possibles : « À retenir » reste à la fin, et rien ne descend sous lui. */
export function movesOf(document: Element, position: number): { up: boolean; down: boolean } {
  const index = document.resolve(position).index(0);
  const isFixed = (node: Element | null) => !node || node.type.name === "takeaways";
  const node = document.maybeChild(index);
  return { up: index > 0 && !isFixed(node), down: !isFixed(node) && !isFixed(document.maybeChild(index + 1)) };
}

/** Échange un bloc avec son voisin. Rend sa nouvelle place. */
export function moveBlock(editor: Editor, position: number, step: 1 | -1): number {
  const { state, view } = editor;
  const node = state.doc.nodeAt(position)!;
  const next = step > 0 ? state.doc.nodeAt(position + node.nodeSize)! : state.doc.resolve(position).nodeBefore!;
  const target = step > 0 ? position + next.nodeSize : position - next.nodeSize;
  const from = Math.min(position, target);
  const change = state.tr.replaceWith(from, from + node.nodeSize + next.nodeSize, step > 0 ? [next, node] : [node, next]);
  view.dispatch(enter(change, target).setMeta(places, { active: target, open: null }));
  return target;
}

/** Retire un bloc. L'article garde toujours un endroit où écrire. Rend la place du bloc suivant. */
export function removeBlock(editor: Editor, position: number): number {
  const { state, view, schema } = editor;
  const node = state.doc.nodeAt(position)!;
  const change = state.tr;
  const others = state.doc.childCount - (state.doc.lastChild?.type.name === "takeaways" ? 1 : 0);
  if (others === 1 && node.type.name !== "takeaways") {
    change.replaceWith(position, position + node.nodeSize, schema.nodes.paragraph!.create());
  } else {
    change.delete(position, position + node.nodeSize);
  }
  // Le dernier bloc retiré, on revient sur celui d'avant.
  const target = change.doc.nodeAt(position) ? position : position - change.doc.lastChild!.nodeSize;
  view.dispatch(change.setMeta(places, { active: target }));
  return target;
}

// ---------- les touches ----------

const caret = (editor: Editor) => {
  const { selection } = editor.state;
  return selection instanceof TextSelection && selection.empty ? selection.$from : null;
};

/** Remplace le bloc du curseur par un paragraphe vide. */
function becomeParagraph(editor: Editor): boolean {
  const { state, view, schema } = editor;
  const start = state.selection.$from.before(1);
  const change = state.tr.replaceWith(start, start + state.doc.nodeAt(start)!.nodeSize, schema.nodes.paragraph!.create());
  view.dispatch(enter(change, start));
  return true;
}

/** Continue dans un paragraphe après le bloc du curseur, moins sa dernière ligne vide. */
function leaveBlock(editor: Editor, without = 0): boolean {
  const { state, view, schema } = editor;
  const end = state.selection.$from.after(1);
  const change = state.tr;
  if (without) {
    change.delete(end - 1 - without, end - 1);
  }
  const after = change.mapping.map(end);
  if (!isBlank(change.doc.nodeAt(after))) {
    change.insert(after, schema.nodes.paragraph!.create());
  }
  view.dispatch(enter(change, after).scrollIntoView());
  return true;
}

function onEnter(editor: Editor): boolean {
  const { selection, doc } = editor.state;
  if (selection instanceof NodeSelection) {
    // Sur un élément choisi, « Entrée » ouvre ses réglages, ou mène à son premier champ.
    if (selection.node.isInline || ["formula", "chart"].includes(selection.node.type.name)) {
      mark(editor, { open: selection.from });
    } else {
      focusInside(editor, selection.from);
    }
    return true;
  }
  const { $from: place, empty } = selection;
  const { parent } = place;
  const isEmpty = empty && !parent.content.size;
  switch (parent.type.name) {
    case "point":
      if (isEmpty && place.index(1) === place.node(1).childCount - 1) {
        return place.node(1).childCount === 1 ? becomeParagraph(editor) : leaveBlock(editor, parent.nodeSize);
      }
      return editor.commands.splitBlock();
    case "takeaway":
      return isEmpty || editor.commands.splitBlock();
    case "quoteWords":
      return editor.commands.setTextSelection(place.after() + 1);
    case "quoteAuthor":
      return leaveBlock(editor);
    case "heading":
    case "subheading":
      return empty && place.parentOffset === parent.content.size ? leaveBlock(editor) : editor.commands.splitBlock();
    default:
      return parent.type.spec.code || doc.childCount === 0 ? false : editor.commands.splitBlock();
  }
}

/** Au début d'un bloc, « Retour arrière » ne supprime jamais d'un coup un tableau ou un graphique : il le choisit d'abord. */
function onBackspace(editor: Editor): boolean {
  const place = caret(editor);
  if (!place || place.parentOffset) {
    return false;
  }
  const { state, view } = editor;
  const { parent } = place;
  const top = place.node(1);
  const isFirstLine = place.depth === 1 || place.index(1) === 0;
  if (!isFirstLine) {
    return parent.type.name === "quoteAuthor" ? editor.commands.setTextSelection(place.before() - 1) : false;
  }
  if (!top.textContent && top.type.name !== "paragraph" && !hasFormula(top) && top.childCount <= (top.type.name === "quote" ? 2 : 1)) {
    return top.type.name === "takeaways" ? (removeBlock(editor, place.before(1)), true) : becomeParagraph(editor);
  }
  const start = place.before(1);
  const before = state.doc.resolve(start).nodeBefore;
  if (!before) {
    return true;
  }
  if (before.isTextblock && !before.type.spec.code && parent.type.name === "paragraph") {
    return false;
  }
  const change = state.tr;
  if (isBlank(top) && state.doc.childCount > 1) {
    change.delete(start, start + top.nodeSize);
  }
  const target = start - before.nodeSize;
  change.setSelection(before.isAtom ? NodeSelection.create(change.doc, target) : Selection.near(change.doc.resolve(start - 1), -1));
  view.dispatch(change.scrollIntoView());
  return true;
}

function hasFormula(node: Element): boolean {
  let found = false;
  node.descendants((child) => void (found ||= child.type.name === "inlineFormula"));
  return found;
}

/** La même prudence avec « Supprimer », à la fin d'un bloc. */
function onDelete(editor: Editor): boolean {
  const place = caret(editor);
  if (!place || place.parentOffset < place.parent.content.size || (place.depth > 1 && place.index(1) < place.node(1).childCount - 1)) {
    return false;
  }
  const { state, view } = editor;
  const end = place.after(1);
  const next = state.doc.nodeAt(end);
  if (!next || (next.isTextblock && !next.type.spec.code && place.depth === 1)) {
    return !next;
  }
  if (next.isAtom) {
    view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, end)).scrollIntoView());
  }
  return true;
}

/** Mène au premier champ ou bouton d'un élément. @returns faux s'il n'en a pas, comme une citation */
export function focusInside(editor: Editor, position: number): boolean {
  const element = editor.view.nodeDOM(position) as HTMLElement | null;
  const field = element?.querySelector<HTMLElement>("input, textarea, button");
  field?.focus();
  return Boolean(field);
}

interface GestureOptions {
  /** Où va « Tab » depuis le texte : la barre de mise en forme, ou le bouton « + ». */
  onTab: () => boolean;
}

export const Gestures = Extension.create<GestureOptions>({
  name: "gestures",
  priority: 2000,
  addOptions: () => ({ onTab: () => false }),
  addProseMirrorPlugins: () => [placesPlugin],
  addKeyboardShortcuts() {
    const { editor, options } = this;
    return {
      Enter: () => onEnter(editor),
      "Shift-Enter": () => (editor.state.selection.$from.parent.type.spec.code ? editor.commands.newlineInCode() : onEnter(editor)),
      "Mod-Enter": () => editor.state.selection.$from.parent.type.spec.code === true && leaveBlock(editor),
      Backspace: () => onBackspace(editor),
      Delete: () => onDelete(editor),
      Tab: () => {
        const { selection } = editor.state;
        if (selection instanceof NodeSelection && !selection.node.isInline && focusInside(editor, selection.from)) {
          return true;
        }
        return options.onTab();
      },
    };
  },
});
