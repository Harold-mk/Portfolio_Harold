import { type ReactNode, type RefObject, useState } from "react";
import type { Problem } from "./api";
import { Dialog } from "./Dialog";
import { AddButton, Gestures } from "./editing";
import { Buttons } from "./parts";
import type { Text } from "./projects";
import { explain, quoted } from "./texts";
import { useSubmit } from "./useSubmit";

/** Une ligne de la boîte. Une ligne nouvelle n'a pas encore d'identifiant. */
export interface NamedLine {
  id: string | null;
  name: Text;
}

interface ListBoxProps<T extends NamedLine> {
  title: string;
  lines: T[];
  onLines: (lines: T[]) => void;
  newLine: () => T;
  /** Des noms en français seulement : les étiquettes du blog. */
  french?: boolean;
  /** Le nombre de colonnes, quand il y en a plus que les deux langues. */
  layout?: string;
  before?: { head: ReactNode; cell: (line: T, index: number) => ReactNode };
  after?: { head: ReactNode; cell: (line: T, index: number) => ReactNode };
  /** Pourquoi cette ligne ne peut pas partir, ou rien. */
  keeps: (line: T) => string;
  /** Une ligne qui ne bouge pas et ne se supprime pas : la dernière. */
  staysLast?: (line: T) => boolean;
  /** Pourquoi cette liste ne peut pas être enregistrée, ou rien. */
  refuses?: (written: T[]) => string;
  save: (lines: T[]) => Promise<void>;
  explainRefusal?: (problem: Problem) => string | undefined;
  list: RefObject<HTMLUListElement | null>;
  onClose: () => void;
}

/** Place le curseur dans la liste, après son affichage. */
export const focusIn = (list: RefObject<HTMLElement | null>, selector: string) =>
  setTimeout(() => list.current?.querySelector<HTMLElement>(selector)?.focus());

/** La formule facultative d'une ligne, montrée comme sur le site. */
export const formulaColumn = <T extends NamedLine & { formula: string }>(lines: T[], onLines: (lines: T[]) => void) => ({
  head: <span>Formule</span>,
  cell: (line: T, index: number) => (
    <input
      className="ad-saisie ad-manuscrit"
      aria-label={`Formule, ligne ${index + 1}`}
      placeholder="Formule"
      value={line.formula}
      onChange={(event) => onLines(lines.map((other, i) => (i === index ? { ...other, formula: event.target.value } : other)))}
    />
  ),
});

/** Des noms, dans l'ordre du site : catégories des projets, étiquettes du blog, domaines de compétences, objets du formulaire. */
export function ListBox<T extends NamedLine>(props: ListBoxProps<T>) {
  const { title, lines, onLines, newLine, french, layout = "", before, after, keeps, staysLast = () => false, refuses, save, explainRefusal, list, onClose } = props;
  const [error, setError] = useState("");
  const rename = (index: number, name: Partial<Text>) =>
    onLines(lines.map((line, i) => (i === index ? { ...line, name: { ...line.name, ...name } } : line)));

  const { submit, busy } = useSubmit(
    async () => {
      const written = lines.filter(({ name }) => name.fr.trim() || name.en.trim());
      const untranslated = french ? -1 : lines.findIndex(({ name }) => Boolean(name.fr.trim()) !== Boolean(name.en.trim()));
      if (untranslated >= 0) {
        const { name } = lines[untranslated]!;
        setError(name.fr.trim() ? `Il manque l’anglais de ${quoted(name.fr.trim())}.` : `Il manque le français de ${quoted(name.en.trim())}.`);
        focusIn(list, `li:nth-child(${untranslated + 1}) input[name=${name.fr.trim() ? "english" : "french"}]`);
        return;
      }
      const refusal = refuses?.(written);
      if (refusal) {
        setError(refusal);
        return;
      }
      await save(written);
    },
    (problem) => setError(explainRefusal?.(problem) ?? explain(problem)),
  );

  const moving = lines.filter((line) => !staysLast(line));
  const last = lines.filter(staysLast);
  const input = (line: T, i: number, language: keyof Text, label: string) => (
    <input
      className="ad-saisie"
      name={language === "fr" ? "french" : "english"}
      lang={language === "en" ? "en" : undefined}
      aria-label={`${label}, ligne ${i + 1}`}
      placeholder={label}
      value={line.name[language]}
      onChange={(event) => rename(i, { [language]: event.target.value })}
    />
  );
  return (
    <Dialog title={title} large onClose={onClose}>
      <form noValidate onSubmit={submit}>
        <div>
          {!french && (
            <div className={`ad-rangee ad-rangee--tete ${layout}`} aria-hidden="true">
              {before?.head}
              <span>Français</span>
              <span>English</span>
              {after?.head}
              <span />
            </div>
          )}
          <ul ref={list}>
            {lines.map((line, i) => (
              <li key={i} className={`ad-rangee ${layout}`}>
                {before?.cell(line, i)}
                {input(line, i, "fr", french ? "Nom" : "Français")}
                {!french && input(line, i, "en", "English")}
                {after?.cell(line, i)}
                {staysLast(line) ? (
                  <span className="ad-gestes" />
                ) : (
                  <Gestures
                    list={moving}
                    index={i}
                    name={line.name.fr.trim() || "cette ligne"}
                    upOnly
                    onChange={(changed) => {
                      const refusal = changed.length < moving.length ? keeps(line) : "";
                      setError(refusal);
                      if (!refusal) {
                        onLines([...changed, ...last]);
                      }
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
          <AddButton
            onClick={() => {
              onLines([...moving, newLine(), ...last]);
              focusIn(list, `li:nth-child(${moving.length + 1}) input`);
            }}
          >
            Ligne
          </AddButton>
        </div>
        {error && (
          <p className="ad-erreur" role="alert">
            {error}
          </p>
        )}
        <Buttons verb="Enregistrer" busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}
