import { type Editor, getMarkRange, getSchema, posToDOMRect } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { type FormEvent, type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Gestures, type Kind, inlinePanel, insertBlock, mark, moveBlock, movesOf, placesOf, removeBlock } from "./articleGestures";
import { articleNodes, isAddress, toDocument } from "./articleSchema";
import { ArticleTools, FormulaField, WIDGET_VIEWS } from "./articleWidgets";
import type { Block } from "./articles";
import { Dialog } from "./Dialog";
import { TextField } from "./fields";
import { inlineFormula } from "./formulas";
import { PlusIcon } from "./icons";
import { Buttons } from "./parts";
import { explain } from "./texts";

interface ArticleTextProps {
  /** Le texte à l'ouverture. Ensuite, l'éditeur le tient. */
  blocks: Block[];
  onReady: (editor: Editor) => void;
  onChange: () => void;
}

type Box = { kind: "definition"; from: number; to: number; word: string; note: string } | { kind: "link"; from: number; to: number; address: string };

/** Le texte d'un article, écrit dans la page (A-04). */
export function ArticleText({ blocks, onReady, onChange }: ArticleTextProps) {
  const [box, setBox] = useState<Box | null>(null);
  const text = useRef<HTMLDivElement>(null);
  const [extensions] = useState(() => [
    ...articleNodes(WIDGET_VIEWS),
    Gestures.configure({
      onTab: () => {
        // Des mots choisis mènent à la barre, sinon au bouton « + » du bloc.
        const next = text.current?.querySelector<HTMLElement>(".ad-bulle button") ?? text.current?.querySelector<HTMLElement>(".ad-poignee[tabindex='0']");
        next?.focus();
        return Boolean(next);
      },
    }),
  ]);
  const [content] = useState(() => toDocument(getSchema(extensions), blocks).toJSON() as object);
  const editor = useEditor({
    extensions,
    content,
    // SEC-10 : aucun style écrit par un script. Ceux de l'éditeur sont dans article.css.
    injectCSS: false,
    editorProps: {
      attributes: { "aria-label": "Texte de l’article", "aria-multiline": "true" },
      handleClick: (view, position, event) => {
        const range = (event.target as HTMLElement).closest("dfn") && definitionAt(editor, position);
        if (range && view.state.selection.empty) {
          setBox({ kind: "definition", ...range });
        }
        return false;
      },
    },
    onUpdate: onChange,
  });
  useEffect(() => onReady(editor), [editor]);
  return (
    <div className="ad-corps" ref={text}>
      <EditorContent editor={editor} />
      <Bubble editor={editor} onBox={setBox} />
      <Handles editor={editor} />
      <InlineFormulaPanel editor={editor} />
      {box?.kind === "definition" && <DefinitionBox editor={editor} {...box} onClose={() => setBox(null)} />}
      {box?.kind === "link" && <LinkBox editor={editor} {...box} onClose={() => setBox(null)} />}
    </div>
  );
}

function definitionAt(editor: Editor, position: number) {
  const type = editor.schema.marks.definition!;
  const range = getMarkRange(editor.state.doc.resolve(position), type);
  const found = range && editor.state.doc.nodeAt(range.from)?.marks.find((each) => each.type === type);
  return found ? { ...range, word: found.attrs.word as string, note: found.attrs.note as string } : null;
}

// ---------- la barre des mots choisis ----------

const LONGEST_MARK = 45;

/** Les mots choisis, sans les espaces autour : un double clic prend aussi celle qui suit. */
function chosen(editor: Editor): { from: number; to: number; words: string; inParagraph: boolean } | null {
  const { selection, doc } = editor.state;
  const { $from, $to, from, to } = selection;
  if (!(selection instanceof TextSelection) || selection.empty || !$from.sameParent($to) || !$from.parent.type.allowsMarkType(editor.schema.marks.bold!)) {
    return null;
  }
  // Une formule compte pour un signe.
  const words = doc.textBetween(from, to, "", "\ufffc");
  const trimmed = words.trim();
  const before = words.length - words.trimStart().length;
  return trimmed
    ? { from: from + before, to: from + before + trimmed.length, words: trimmed.replaceAll("\ufffc", ""), inParagraph: $from.parent.type.name === "paragraph" }
    : null;
}

function Bubble({ editor, onBox }: { editor: Editor; onBox: (box: Box) => void }) {
  const { notify } = useContext(ArticleTools);
  const bar = useRef<HTMLDivElement>(null);
  const [hasFocus, setHasFocus] = useState(false);
  const shown = useEditorState({
    editor,
    selector: ({ editor: { state } }) => {
      const words = chosen(editor);
      const active = (name: string) => state.doc.rangeHasMark(state.selection.from, state.selection.to, state.schema.marks[name]!);
      return words && { ...words, bold: active("bold"), italic: active("italic"), link: active("link"), definition: active("definition"), highlight: active("highlight") };
    },
  });
  useEffect(() => {
    // Le focus passe du texte à la barre : on regarde où il est arrivé.
    const look = () =>
      setTimeout(() => setHasFocus(document.activeElement === editor.view.dom || Boolean(bar.current?.contains(document.activeElement))));
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", look);
    return () => {
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", look);
    };
  }, [editor]);
  const isShown = shown && hasFocus;
  useLayoutEffect(() => {
    const element = bar.current;
    if (!isShown || !element) {
      return;
    }
    const place = () => {
      const words = posToDOMRect(editor.view, shown.from, shown.to);
      const { offsetWidth: width, offsetHeight: height } = element;
      const below = matchMedia("(hover: none)").matches || words.top < height + 80;
      const left = Math.min(Math.max(words.left + words.width / 2 - width / 2, 8), document.documentElement.clientWidth - width - 8);
      element.style.left = `${left}px`;
      element.style.top = `${below ? Math.min(words.bottom + 12, innerHeight - height - 8) : words.top - height - 10}px`;
    };
    place();
    addEventListener("scroll", place, { passive: true });
    addEventListener("resize", place);
    return () => {
      removeEventListener("scroll", place);
      removeEventListener("resize", place);
    };
  }, [isShown, shown?.from, shown?.to, editor]);
  if (!isShown) {
    return null;
  }
  const { from, to, words } = shown;
  const toggle = (name: string) => editor.chain().focus().toggleMark(name).run();
  const highlight = () => {
    const type = editor.schema.marks.highlight!;
    if (shown.highlight) {
      editor.chain().focus().unsetMark("highlight", { extendEmptyMarkRange: true }).run();
      return;
    }
    // Deux surlignages voisins n'en font qu'un : c'est sa longueur entière qui compte.
    const change = editor.state.tr.addMark(from, to, type.create());
    const { from: start, to: end } = getMarkRange(change.doc.resolve(from + 1), type) ?? { from, to };
    if (change.doc.textBetween(start, end, "", " ").length > LONGEST_MARK) {
      notify("Le surlignage se garde pour quelques mots.");
      return;
    }
    editor.view.dispatch(change);
    editor.commands.focus();
  };
  const define = () => {
    const known = definitionAt(editor, from + 1);
    onBox(known ? { kind: "definition", ...known } : { kind: "definition", from, to, word: words.slice(0, LONGEST_NOTE), note: "" });
  };
  const link = () => {
    const type = editor.schema.marks.link!;
    const range = shown.link ? getMarkRange(editor.state.doc.resolve(from + 1), type) : undefined;
    const address = range && (editor.state.doc.nodeAt(range.from)?.marks.find((each) => each.type === type)?.attrs.href as string | undefined);
    onBox(range && address ? { kind: "link", ...range, address } : { kind: "link", from, to, address: "https://" });
  };
  const formula = () => {
    const { state, view, schema } = editor;
    view.dispatch(state.tr.replaceWith(from, to, schema.nodes.inlineFormula!.create({ latex: words, mathml: inlineFormula(words) ?? "" })));
    mark(editor, { open: from });
  };
  const buttons: [ReactNode, () => void, boolean?][] = [
    [<b key="bold">Gras</b>, () => toggle("bold"), shown.bold],
    [<i key="italic">Italique</i>, () => toggle("italic"), shown.italic],
    ["Lien", link, shown.link],
    ...(shown.inParagraph ? ([["Définition", define, shown.definition]] as [ReactNode, () => void, boolean][]) : []),
    ...(words ? ([["Formule", formula]] as [ReactNode, () => void][]) : []),
    ["Surligner", highlight, shown.highlight],
  ];
  return (
    <div
      className="ad-bulle"
      role="toolbar"
      aria-label="Mise en forme"
      ref={bar}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          editor.commands.focus();
        }
      }}
    >
      {buttons.map(([name, action, isPressed], i) => (
        // Un appui ne prend pas la sélection au texte.
        <button key={i} type="button" aria-pressed={isPressed} onMouseDown={(event) => event.preventDefault()} onClick={action}>
          {name}
        </button>
      ))}
    </div>
  );
}

// ---------- mot expliqué et lien ----------

/** Une définition est une phrase courte (choix 11). */
const LONGEST_NOTE = 90;

interface BoxProps {
  editor: Editor;
  from: number;
  to: number;
  onClose: () => void;
}

function DefinitionBox({ editor, from, to, word: known, note: written, onClose }: BoxProps & { word: string; note: string }) {
  const [word, setWord] = useState(known);
  const [note, setNote] = useState(written);
  const [isRefused, setRefused] = useState(false);
  const isNew = !written;
  const form = useRef<HTMLFormElement>(null);
  // Le mot est déjà là : il reste à écrire sa phrase.
  useEffect(() => form.current?.querySelector("textarea")?.focus(), []);
  const save = (event: FormEvent) => {
    event.preventDefault();
    const sentence = note.trim();
    if (!word.trim() || !sentence) {
      setRefused(true);
      return;
    }
    onClose();
    // Après « : », une phrase commence en minuscule, sauf un sigle.
    const start = /^\p{Lu}\p{Lu}/u.test(sentence) ? sentence : sentence.charAt(0).toLowerCase() + sentence.slice(1);
    editor.view.dispatch(editor.state.tr.addMark(from, to, editor.schema.marks.definition!.create({ word: word.trim(), note: start })));
    editor.chain().focus().setTextSelection(to).run();
  };
  return (
    <Dialog title="Définition" onClose={onClose}>
      <form
        noValidate
        ref={form}
        onSubmit={save}
        onKeyDown={(event) => {
          // Une phrase tient sur une ligne : « Entrée » enregistre.
          if (event.key === "Enter" && event.target instanceof HTMLTextAreaElement && !event.nativeEvent.isComposing) {
            event.preventDefault();
            form.current!.requestSubmit();
          }
        }}
      >
        <TextField label="Mot" name="word" maxLength={LONGEST_NOTE} value={word} error={isRefused && !word.trim() ? "Ce champ est vide." : ""} onChange={setWord} />
        <TextField
          label="En une phrase courte"
          name="note"
          long
          maxLength={LONGEST_NOTE}
          value={note}
          error={isRefused && !note.trim() ? "Ce champ est vide." : ""}
          onChange={(sentence) => setNote(sentence.replaceAll("\n", " "))}
        />
        <BoxButtons editor={editor} from={from} to={to} name="definition" isNew={isNew} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function LinkBox({ editor, from, to, address: known, onClose }: BoxProps & { address: string }) {
  const [address, setAddress] = useState(known);
  const [error, setError] = useState("");
  const isNew = known === "https://";
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!isAddress(address.trim())) {
      setError(explain({ problem: "NOT_A_LINK" }));
      return;
    }
    onClose();
    editor.view.dispatch(editor.state.tr.addMark(from, to, editor.schema.marks.link!.create({ href: address.trim() })));
    editor.chain().focus().setTextSelection(to).run();
  };
  return (
    <Dialog title="Lien" onClose={onClose}>
      <form noValidate onSubmit={save}>
        <TextField
          label="Adresse"
          name="address"
          type="url"
          value={address}
          error={error}
          onChange={(written) => {
            setAddress(written);
            setError("");
          }}
        />
        <BoxButtons editor={editor} from={from} to={to} name="link" isNew={isNew} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function BoxButtons({ editor, from, to, name, isNew, onClose }: BoxProps & { name: string; isNew: boolean }) {
  return (
    <Buttons verb={isNew ? "Ajouter" : "Enregistrer"} busy={false} onClose={onClose}>
      {!isNew && (
        <button
          type="button"
          className="ad-action ad-loin"
          onClick={() => {
            onClose();
            editor.view.dispatch(editor.state.tr.removeMark(from, to, editor.schema.marks[name]));
            editor.chain().focus().setTextSelection(to).run();
          }}
        >
          Retirer
        </button>
      )}
    </Buttons>
  );
}

// ---------- formule dans une phrase ----------

function InlineFormulaPanel({ editor }: { editor: Editor }) {
  const panel = useRef<HTMLDivElement>(null);
  const shown = useEditorState({
    editor,
    selector: ({ editor: { state } }) => {
      const { open } = placesOf(state);
      const node = open === null ? null : state.doc.nodeAt(open);
      return node?.type.name === "inlineFormula" ? { at: open!, latex: node.attrs.latex as string } : null;
    },
  });
  const at = shown?.at;
  useEffect(() => {
    if (at !== undefined) {
      panel.current?.querySelector("textarea")?.focus({ preventScroll: true });
    }
  }, [at]);
  if (!shown) {
    return null;
  }
  const { state, view, schema } = editor;
  const close = () => {
    mark(editor, { open: null });
    // Une formule vide ne montre rien : elle s'en va.
    const change = shown.latex.trim() ? editor.state.tr : editor.state.tr.delete(shown.at, shown.at + 1);
    view.dispatch(change.setSelection(TextSelection.create(change.doc, change.mapping.map(shown.at + 1))));
    view.focus();
  };
  return createPortal(
    <div
      className="ad-panneau ad-panneau--phrase"
      ref={panel}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}
    >
      <FormulaField
        latex={shown.latex}
        onChange={(latex) => {
          const mathml = inlineFormula(latex);
          const change = editor.state.tr.setNodeAttribute(shown.at, "latex", latex);
          view.dispatch(mathml === null ? change : change.setNodeAttribute(shown.at, "mathml", mathml));
        }}
      />
      <div className="ad-actions">
        <button type="button" className="ad-action" onClick={close}>
          Fermer
        </button>
        <button
          type="button"
          className="ad-action"
          onClick={() => {
            // Elle redevient les signes tapés, dans la phrase.
            const words = shown.latex.trim() ? schema.text(shown.latex.trim()) : [];
            view.dispatch(state.tr.replaceWith(shown.at, shown.at + 1, words));
            view.focus();
          }}
        >
          Retirer la formule
        </button>
      </div>
    </div>,
    inlinePanel,
  );
}

// ---------- le bouton « + » et son menu ----------

const KINDS: [Kind, string][] = [
  ["PARAGRAPH", "Paragraphe"],
  ["HEADING", "Titre"],
  ["SUBHEADING", "Sous-titre"],
  ["LIST", "Liste"],
  ["QUOTE", "Citation"],
  ["PICTURES", "Image"],
  ["FORMULA", "Formule"],
  ["CHART", "Graphique"],
  ["TABLE", "Tableau"],
  ["CODE", "Code"],
  ["TAKEAWAYS", "À retenir"],
];

interface Handle {
  at: number;
  top: number;
  height: number;
  isTall: boolean;
}

/** Le bouton « + » du bloc en cours, de celui que la souris survole, et du dernier. */
function Handles({ editor }: { editor: Editor }) {
  const { pickImage } = useContext(ArticleTools);
  const [handles, setHandles] = useState<Handle[]>([]);
  const [hovered, setHovered] = useState<number | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const place = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { doc, active } = useEditorState({ editor, selector: ({ editor: { state } }) => ({ doc: state.doc, active: placesOf(state).active }) });
  const last = doc.content.size - doc.lastChild!.nodeSize;
  const current = active !== null && doc.nodeAt(active) ? active : last;

  useLayoutEffect(() => {
    const measure = () => {
      spreadDefinitions(editor.view.dom);
      setHandles(
        [...new Set([current, last, hovered ?? current])].flatMap((at) => {
          const block = editor.view.nodeDOM(at);
          const name = editor.state.doc.nodeAt(at)?.type.name;
          return block instanceof HTMLElement ? [{ at, top: block.offsetTop, height: block.offsetHeight, isTall: name === "heading" || name === "takeaways" }] : [];
        }),
      );
    };
    measure();
    // Une image arrive, un panneau s'ouvre, la fenêtre change de largeur : les blocs bougent.
    const observer = new ResizeObserver(measure);
    observer.observe(editor.view.dom);
    return () => observer.disconnect();
  }, [editor, doc, current, last, hovered]);

  useEffect(() => {
    const follow = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        return;
      }
      const page = editor.view.dom.getBoundingClientRect();
      const beside = 70;
      let found: number | null = null;
      if (event.clientX > page.left - beside && event.clientX < page.right) {
        editor.state.doc.forEach((_node, at) => {
          const block = editor.view.nodeDOM(at);
          const box = block instanceof HTMLElement ? block.getBoundingClientRect() : null;
          if (box && event.clientY >= box.top && event.clientY < box.bottom) {
            found = at;
          }
        });
      }
      setHovered(found);
    };
    document.addEventListener("pointermove", follow);
    return () => document.removeEventListener("pointermove", follow);
  }, [editor]);

  const buttonOf = (at: number) => place.current!.querySelector<HTMLElement>(`[data-at="${at}"]`);
  useLayoutEffect(() => {
    const element = list.current!;
    if (menu === null) {
      return;
    }
    element.showPopover();
    const button = buttonOf(menu)!.getBoundingClientRect();
    const within = (value: number, most: number) => Math.max(8, Math.min(value, most - 8));
    element.style.left = `${within(button.left, document.documentElement.clientWidth - element.offsetWidth)}px`;
    element.style.top = `${within(button.bottom + 6, innerHeight - element.offsetHeight)}px`;
    element.querySelector("button")!.focus();
  }, [menu]);

  const close = () => list.current!.hidePopover();
  /** Après un déplacement, le clavier reste sur le bouton du bloc. */
  const refocus = (at: number) => setTimeout(() => buttonOf(at)?.focus({ preventScroll: true }));
  const moves = menu === null ? null : movesOf(doc, menu);
  const add = (kind: Kind, at: number) => {
    close();
    if (kind === "PICTURES") {
      pickImage((image) => insertBlock(editor, kind, at, { kind, pictures: [{ image: image.id, name: "", value: "" }], caption: "" }));
    } else {
      insertBlock(editor, kind, at);
    }
  };
  return (
    <div
      ref={place}
      onKeyDown={(event) => {
        // Après une suppression, le clavier est sur un bouton : « Ctrl Z » l'annule quand même.
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
          event.preventDefault();
          editor.chain()[event.shiftKey ? "redo" : "undo"]().focus().run();
        }
      }}
    >
      {handles.map(({ at, top, height, isTall }) => (
        <div key={at} className={`ad-prise ${isTall ? "ad-prise--basse" : ""}`} style={{ top, height }}>
          <button
            type="button"
            className="ad-poignee"
            aria-haspopup="menu"
            aria-expanded={menu === at}
            aria-label="Ajouter ou déplacer"
            title="Ajouter ou déplacer"
            data-at={at}
            tabIndex={at === current ? 0 : -1}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => (menu === at ? close() : setMenu(at))}
          >
            <PlusIcon />
          </button>
        </div>
      ))}
      <div
        className="ad-menu-ajout"
        popover="auto"
        role="menu"
        aria-label="Ajouter ou déplacer"
        ref={list}
        onToggle={(event) => event.newState === "closed" && setMenu(null)}
        onKeyDown={(event) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
          const items = [...event.currentTarget.querySelectorAll("button")];
          const now = items.indexOf(document.activeElement as HTMLButtonElement);
          const target = step ? items.at((now + step) % items.length) : event.key === "Home" ? items[0] : event.key === "End" ? items.at(-1) : null;
          if (target) {
            event.preventDefault();
            target.focus();
          } else if (event.key === "Tab") {
            close();
          }
        }}
      >
        {menu !== null && moves && (
          <>
            {KINDS.map(([kind, name]) => (
              <button key={kind} type="button" role="menuitem" tabIndex={-1} onClick={() => add(kind, menu)}>
                {name}
              </button>
            ))}
            <hr />
            {([[-1, "Monter", moves.up], [1, "Descendre", moves.down]] as const).map(
              ([step, name, isPossible]) =>
                isPossible && (
                  <button
                    key={name}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      close();
                      refocus(moveBlock(editor, menu, step));
                    }}
                  >
                    {name}
                  </button>
                ),
            )}
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close();
                refocus(removeBlock(editor, menu));
              }}
            >
              Supprimer
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Dans la marge, les définitions de deux paragraphes courts se suivent sans se toucher. */
function spreadDefinitions(text: HTMLElement): void {
  let above = -Infinity;
  for (const notes of text.querySelectorAll<HTMLElement>(".ad-definitions")) {
    notes.style.marginTop = "";
    const isBeside = getComputedStyle(notes).position === "absolute";
    const top = notes.offsetTop + notes.parentElement!.offsetTop;
    const room = 16;
    if (isBeside && top < above + room) {
      notes.style.marginTop = `${above + room - top}px`;
    }
    above = Math.max(top, above + room) + notes.offsetHeight;
  }
}
