import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { Problem } from "./api";
import { useAutoHeight } from "./fields";
import { BackIcon, CrossIcon, DownIcon, PlusIcon, UpIcon } from "./icons";
import { Filters } from "./parts";
import type { Language, Text } from "./projects";
import { time } from "./texts";
import type { Saving } from "./useAutosave";

/** Les pièces d'un éditeur plein écran. On écrit directement dans la page, et tout s'enregistre seul. */

interface BarProps {
  /** Le nom de la liste d'où l'on vient. */
  from: string;
  onBack: () => void;
  /** Rien pour un contenu écrit en français seulement. */
  language?: Language;
  onLanguage?: (language: Language) => void;
  toTranslate?: number;
  saving: Saving;
  /** L'heure du dernier enregistrement, montrée au survol. */
  savedAt: Date | null;
  problem: string;
  children: ReactNode;
}

const STATES: Record<Saving, string> = { SAVED: "Enregistré", SAVING: "Enregistrement…", UNSAVED: "Non enregistré" };

export function EditorBar({ from, onBack, language, onLanguage, toTranslate = 0, saving, savedAt, problem, children }: BarProps) {
  return (
    <>
      <header className="ad-barre ad-noir">
        <button type="button" className="ad-action ad-retour" onClick={onBack}>
          <BackIcon />
          {from}
        </button>
        {language && onLanguage && (
          <Filters
            label="Langue de saisie"
            choices={{
              fr: "Français",
              en: (
                <>
                  English
                  {toTranslate > 0 && (
                    <>
                      <span className="ad-point" />
                      <span className="lu">, {toTranslate} à traduire</span>
                    </>
                  )}
                </>
              ),
            }}
            value={language}
            onChange={onLanguage}
          />
        )}
        <div className="ad-actions">
          <span className="ad-heure" role="status" title={savedAt ? `à ${time(savedAt)}` : undefined}>
            {saving === "UNSAVED" && <span className="ad-point" aria-hidden="true" />}
            {STATES[saving]}
          </span>
          {children}
        </div>
      </header>
      {problem && (
        <p className="ad-hors" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

/** Pourquoi le texte n'est pas enregistré, et ce qu'il devient (choix 5). */
export function explainSaving(problem: Problem | null): string {
  switch (problem?.problem) {
    case undefined:
    case "CHANGED_ELSEWHERE":
      return "";
    case "NETWORK":
      return "Pas de réseau. Votre texte reste dans cette page et s’enregistrera quand la connexion reviendra. Gardez l’onglet ouvert.";
    case "SESSION":
      return "Votre session est fermée. Votre texte reste dans cette page. Reconnectez-vous dans un autre onglet, et il s’enregistrera.";
    case "TOO_LONG":
      return "Ce texte est trop long : il n’est pas enregistré. Raccourcissez-le.";
    case "GONE":
      return "Ce contenu n’existe plus : il a été supprimé ailleurs. Copiez votre texte avant de quitter cette page.";
    default:
      return "Le site ne répond pas comme prévu. Votre texte reste dans cette page, et l’enregistrement recommence seul. Gardez l’onglet ouvert.";
  }
}

const isMissing = (text: Text, language: Language) => language === "en" && Boolean(text.fr.trim()) && !text.en.trim();
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ");

interface AreaProps {
  value: string;
  onChange: (value: string) => void;
  field: string;
  label?: string;
  id?: string;
  className?: string;
  placeholder?: string;
  english?: boolean;
  /** Une ligne vide sépare deux paragraphes. Sans lui, un retour à la ligne devient une espace. */
  long?: boolean;
}

/** Un texte sans cadre, écrit à sa place dans la page. */
export function Area({ value, onChange, field, label, id, className = "", placeholder, english, long }: AreaProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(area);
  return (
    <textarea
      className={`ad-nue ${className}`}
      rows={1}
      ref={area}
      id={id}
      aria-label={label}
      data-field={field}
      lang={english ? "en" : undefined}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(long ? event.target.value : oneLine(event.target.value))}
    />
  );
}

interface TextProps {
  text: Text;
  language: Language;
  onChange: (text: Text) => void;
  /** Le nom du champ pour le serveur, par exemple « steps.0.title ». */
  field: string;
  label: string;
  /** Une ligne de propriété a déjà son nom à côté. */
  id?: string;
  className?: string;
  placeholder?: string;
  long?: boolean;
}

/** Un texte dans la langue choisie. En anglais, le français reste dessous tant que la traduction manque. */
export function TranslatedArea({ text, language, onChange, field, label, id, className, placeholder, long }: TextProps) {
  const missing = isMissing(text, language);
  return (
    <div className={`ad-texte ${missing ? "ad-absent" : ""}`}>
      <Area
        value={text[language]}
        onChange={(value) => onChange({ ...text, [language]: value })}
        field={field}
        {...(id ? { id } : { label })}
        {...(className ? { className } : {})}
        {...(language === "fr" && placeholder ? { placeholder } : {})}
        {...(long ? { long } : {})}
        english={language === "en"}
      />
      {missing && <p className="ad-reference">{text.fr}</p>}
    </div>
  );
}

// ---------- texte de plusieurs paragraphes, avec des mots surlignés ----------

const PARAGRAPHS = /\n\s*\n/;
const MARKED = /\[\[(.+?)\]\]/g;

/** Écrit le texte dans la page, élément par élément : aucune balise d'un texte n'est lue (SEC-07). */
function write(element: HTMLElement, text: string): void {
  element.replaceChildren(
    ...text
      .split(PARAGRAPHS)
      .filter((paragraph) => paragraph.trim())
      .map((paragraph) => {
        const line = document.createElement("p");
        let from = 0;
        for (const match of paragraph.matchAll(MARKED)) {
          line.append(paragraph.slice(from, match.index));
          const mark = document.createElement("mark");
          mark.textContent = match[1]!;
          line.append(mark);
          from = match.index + match[0].length;
        }
        line.append(paragraph.slice(from));
        return line;
      }),
  );
}

/** Relit la page : un paragraphe par ligne, et deux crochets autour des mots surlignés. */
function read(element: HTMLElement): string {
  const readNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? "";
    }
    if (node instanceof HTMLBRElement) {
      return "\n";
    }
    if (node instanceof HTMLElement && node.tagName === "MARK") {
      const words = (node.textContent ?? "").trim();
      return words ? `[[${words}]]` : "";
    }
    return [...node.childNodes].map(readNode).join("");
  };
  const blocks: string[] = [];
  let loose = "";
  for (const child of element.childNodes) {
    if (isParagraph(child)) {
      blocks.push(loose, readNode(child));
      loose = "";
    } else {
      loose += readNode(child);
    }
  }
  return [...blocks, loose].map((block) => block.trim()).filter(Boolean).join("\n\n").replace(/[\u00a0\u202f]/g, " ").trim();
}

function isParagraph(node: Node): boolean {
  return node instanceof HTMLElement && /^(P|DIV)$/.test(node.tagName);
}

/** Firefox retire le paragraphe d'un texte remplacé en entier : ses mots en retrouvent un, et le curseur garde sa place. */
function gatherLooseWords(element: HTMLElement): void {
  const loose = [...element.childNodes].filter((child) => !isParagraph(child));
  if (!loose.some((child) => child.textContent?.trim())) {
    return;
  }
  const selection = getSelection();
  const { anchorNode, anchorOffset = 0, focusNode, focusOffset = 0 } = selection ?? {};
  let line: HTMLElement | null = null;
  for (const child of loose) {
    if (!line || child.previousSibling !== line) {
      line = document.createElement("p");
      child.before(line);
    }
    line.append(child);
  }
  if (anchorNode && focusNode && anchorNode !== element && focusNode !== element) {
    selection!.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
  } else if (line && element.contains(anchorNode ?? null)) {
    selection!.selectAllChildren(line);
    selection!.collapseToEnd();
  }
}

function clear(element: HTMLElement): void {
  element.replaceChildren();
  delete element.dataset.empty;
}

/** Le premier mot d'un texte vide entre dans un paragraphe, comme les suivants. */
function startParagraph(element: HTMLElement): void {
  if (element.firstChild) {
    return;
  }
  const line = document.createElement("p");
  line.append(document.createElement("br"));
  element.append(line);
  element.dataset.empty = "";
  getSelection()?.collapse(line, 0);
}

/** Ce que deviennent les mots choisis, sur le site. */
export type Emphasis = "HIGHLIGHT" | "BOLD";

interface RichTextProps extends Omit<TextProps, "id" | "className" | "long"> {
  emphasis?: Emphasis;
  /** Un seul paragraphe : un retour à la ligne devient une espace. */
  single?: boolean;
}

const plain = (text: string) => text.replace(MARKED, "$1");

export function TranslatedRichText({ text, language, onChange, field, label, placeholder, emphasis = "HIGHLIGHT", single }: RichTextProps) {
  const editor = useRef<HTMLDivElement>(null);
  const missing = isMissing(text, language);
  const value = text[language];
  // Le navigateur tient le texte pendant la frappe. Il n'est réécrit que si le changement vient d'ailleurs.
  useEffect(() => {
    if (editor.current && read(editor.current) !== value.trim()) {
      write(editor.current, value);
    }
  }, [value, language]);
  const changed = (isComposing = false) => {
    const element = editor.current!;
    // Un clavier qui compose un mot tient encore ses lettres : les paragraphes attendent la fin du mot.
    if (!isComposing) {
      if (element.textContent?.trim()) {
        delete element.dataset.empty;
        gatherLooseWords(element);
      } else {
        clear(element);
        startParagraph(element);
      }
    }
    onChange({ ...text, [language]: single ? oneLine(read(element)) : read(element) });
  };
  return (
    <div className={missing ? "ad-absent" : undefined}>
      <div
        key={language}
        className={`ad-riche ${emphasis === "BOLD" ? "ad-riche--gras" : ""}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline={!single}
        aria-label={label}
        data-field={field}
        data-rich={emphasis}
        data-vide={language === "fr" ? placeholder : ""}
        lang={language === "en" ? "en" : undefined}
        ref={editor}
        onFocus={() => {
          document.execCommand("defaultParagraphSeparator", false, "p");
          startParagraph(editor.current!);
        }}
        onBlur={() => {
          if ("empty" in editor.current!.dataset) {
            clear(editor.current!);
          } else if (single && editor.current!.childElementCount > 1) {
            write(editor.current!, value);
          }
        }}
        onKeyDown={(event) => {
          if (single && event.key === "Enter") {
            event.preventDefault();
          }
        }}
        onInput={(event) => changed((event.nativeEvent as InputEvent).isComposing)}
        onCompositionEnd={() => changed()}
        onPaste={(event) => {
          // Seuls les mots sont gardés, jamais la mise en forme d'origine.
          event.preventDefault();
          document.execCommand("insertText", false, oneLine(event.clipboardData.getData("text/plain")));
        }}
        onDrop={(event) => event.preventDefault()}
      />
      {missing && <p className="ad-reference">{plain(text.fr).replace(/\n\s*\n/g, " ")}</p>}
    </div>
  );
}

/** Le bouton « Surligner », ou « Mettre en gras », paraît au-dessus des mots choisis. */
export function HighlightBubble() {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const follow = () => {
      if (bubble.current?.contains(document.activeElement)) {
        return;
      }
      const range = chosen();
      if (!range) {
        setPlace(null);
        return;
      }
      const words = range.getBoundingClientRect();
      const below = matchMedia("(hover: none)").matches || words.top < 130;
      setPlace({ left: words.left + words.width / 2, top: below ? words.bottom + 12 : words.top - 56 });
    };
    document.addEventListener("selectionchange", follow);
    addEventListener("scroll", follow, { passive: true });
    return () => {
      document.removeEventListener("selectionchange", follow);
      removeEventListener("scroll", follow);
    };
  }, []);
  useEffect(() => {
    // Le bouton reste entier dans l'écran, même au bord.
    const element = bubble.current;
    if (element && place) {
      const half = element.offsetWidth / 2;
      element.style.left = `${Math.min(Math.max(place.left - half, 8), document.documentElement.clientWidth - 2 * half - 8)}px`;
    }
  }, [place]);
  if (!place) {
    return null;
  }
  const range = chosen();
  const isMarked = Boolean(range && marksIn(range).length);
  const isBold = Boolean(range && elementOf(range.startContainer)?.closest("[data-rich=BOLD]"));
  return (
    <div className="ad-bulle" role="toolbar" aria-label="Mise en forme" ref={bubble} style={{ top: place.top }}>
      <button
        type="button"
        // Un appui ne prend pas la sélection au texte.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          toggleMark();
          setPlace(null);
        }}
      >
        {GESTURES[isBold ? "BOLD" : "HIGHLIGHT"][isMarked ? 1 : 0]}
      </button>
    </div>
  );
}

const GESTURES: Record<Emphasis, [string, string]> = { HIGHLIGHT: ["Surligner", "Ne plus surligner"], BOLD: ["Mettre en gras", "Retirer le gras"] };

function elementOf(node: Node): Element | null {
  return node instanceof Element ? node : node.parentElement;
}

/** Les mots choisis, s'ils sont dans un seul paragraphe d'un texte à surligner. */
function chosen(): Range | null {
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed || !selection.toString().trim()) {
    return null;
  }
  const range = selection.getRangeAt(0);
  const start = elementOf(range.startContainer)?.closest("[data-rich] > *");
  return start && start === elementOf(range.endContainer)?.closest("[data-rich] > *") ? range : null;
}

/** Les surlignages touchés par ce choix. Chaque navigateur place les bords d'un choix à sa façon : seul le texte commun compte. */
function marksIn(range: Range): HTMLElement[] {
  const marks = elementOf(range.startContainer)?.closest("[data-rich] > *")?.querySelectorAll("mark") ?? [];
  return [...marks].filter((mark) => {
    const common = range.cloneRange();
    const whole = document.createRange();
    whole.selectNodeContents(mark);
    if (common.compareBoundaryPoints(Range.START_TO_START, whole) < 0) {
      common.setStart(whole.startContainer, whole.startOffset);
    }
    if (common.compareBoundaryPoints(Range.END_TO_END, whole) > 0) {
      common.setEnd(whole.endContainer, whole.endOffset);
    }
    return common.toString().trim() !== "";
  });
}

function toggleMark(): void {
  const range = chosen();
  const editor = range && elementOf(range.commonAncestorContainer)?.closest<HTMLElement>("[data-rich]");
  if (!range || !editor) {
    return;
  }
  const marks = marksIn(range);
  if (marks.length) {
    marks.forEach((mark) => mark.replaceWith(mark.textContent ?? ""));
  } else {
    const words = range.toString();
    const mark = document.createElement("mark");
    mark.textContent = words.trim();
    range.deleteContents();
    range.insertNode(mark);
    // Un double clic prend aussi l'espace qui suit le mot : il reste en dehors.
    mark.before(words.match(/^\s*/)![0]);
    mark.after(words.match(/\s*$/)![0]);
  }
  editor.normalize();
  getSelection()?.removeAllRanges();
  editor.dispatchEvent(new InputEvent("input", { bubbles: true }));
}

// ---------- propriétés et gestes ----------

export function Property({ name, htmlFor, top, children }: { name: string; htmlFor?: string; top?: boolean; children: ReactNode }) {
  return (
    <div className={`ad-propriete ${top ? "ad-propriete--haut" : ""}`}>
      {htmlFor ? <label htmlFor={htmlFor}>{name}</label> : <span className="ad-nom">{name}</span>}
      <div className="ad-valeur">{children}</div>
    </div>
  );
}

/** Une propriété écrite dans les deux langues. */
export function TextProperty({ name, ...text }: Omit<TextProps, "label" | "id"> & { name: string }) {
  const id = useId();
  return (
    <Property name={name} htmlFor={id}>
      <TranslatedArea {...text} label={name} id={id} />
    </Property>
  );
}

interface ChoicesProps {
  label: string;
  choices: { value: string; name: string }[];
  chosen: string[];
  /** Un seul choix à la fois. */
  single?: boolean;
  field?: string;
  onChange: (chosen: string[]) => void;
}

/** Des mots à cocher. */
export function Choices({ label, choices, chosen: selected, single, field, onChange }: ChoicesProps) {
  const group = useId();
  return (
    <div className="ad-choix" role={single ? "radiogroup" : "group"} aria-label={label}>
      {choices.map(({ value, name }, i) => (
        <label key={value}>
          <input
            type={single ? "radio" : "checkbox"}
            name={group}
            checked={selected.includes(value)}
            {...(i === 0 && field ? { "data-field": field } : {})}
            onChange={(event) =>
              onChange(single ? [value] : event.target.checked ? [...selected, value] : selected.filter((other) => other !== value))
            }
          />
          <span>{name}</span>
        </label>
      ))}
    </div>
  );
}

export function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="ad-action ad-ajouter" onClick={onClick}>
      <PlusIcon />
      {children}
    </button>
  );
}

interface GesturesProps<T> {
  list: T[];
  index: number;
  /** Ce que l'on déplace, par exemple « l'étape 2 ». */
  name: string;
  /** Un élément supprimé seulement, jamais déplacé. */
  fixed?: boolean;
  /** Dans une boîte étroite, « Monter » suffit. */
  upOnly?: boolean;
  onChange: (list: T[]) => void;
  children?: ReactNode;
}

/** Monter, descendre, supprimer. Le curseur suit l'élément déplacé. */
export function Gestures<T>({ list, index, name, fixed, upOnly, onChange, children }: GesturesProps<T>) {
  const place = useRef<HTMLSpanElement>(null);
  const change = (changed: T[], target: number, gesture: string) => {
    const items = place.current?.closest("ol, ul");
    const add = items?.parentElement?.querySelector<HTMLElement>(":scope > .ad-ajouter");
    onChange(changed);
    // Après l'affichage de la nouvelle liste.
    setTimeout(() => {
      const buttons = items?.children[target]?.querySelectorAll<HTMLButtonElement>(".ad-gestes button:not([disabled])") ?? [];
      const button = [...buttons].find((candidate) => candidate.title === gesture) ?? [...buttons].at(-1) ?? add;
      button?.focus({ preventScroll: true });
    });
  };
  const move = (step: number, gesture: string) => {
    const moved = [...list];
    [moved[index], moved[index + step]] = [moved[index + step]!, moved[index]!];
    change(moved, index + step, gesture);
  };
  return (
    <span className="ad-gestes" ref={place}>
      {children}
      {!fixed && (
        <button type="button" aria-label={`Monter ${name}`} title="Monter" disabled={index === 0} onClick={() => move(-1, "Monter")}>
          <UpIcon />
        </button>
      )}
      {!fixed && !upOnly && (
        <button type="button" aria-label={`Descendre ${name}`} title="Descendre" disabled={index === list.length - 1} onClick={() => move(1, "Descendre")}>
          <DownIcon />
        </button>
      )}
      <button
        type="button"
        aria-label={`Supprimer ${name}`}
        title="Supprimer"
        onClick={() => change(list.filter((_, i) => i !== index), Math.min(index, list.length - 2), "Supprimer")}
      >
        <CrossIcon />
      </button>
    </span>
  );
}

/** Le dernier élément touché garde ses gestes visibles : sur un téléphone, il n'y a pas de survol. */
export function useActiveItem() {
  const [active, setActive] = useState<string | null>(null);
  return (key: string) => ({ className: active === key ? "ad-actif" : undefined, onFocus: () => setActive(key), onPointerDown: () => setActive(key) });
}

/** Mène à un champ, au milieu de l'écran. */
export function goToField(field: string): void {
  const target = document.querySelector<HTMLElement>(`[data-field="${field}"]`);
  target?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  target?.focus({ preventScroll: true });
}
