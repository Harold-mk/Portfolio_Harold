import { useEffect, useRef, useState } from "react";
import { get, post } from "./api";
import { Dialog } from "./Dialog";
import { COVERS, Cover } from "./drawings";
import { ListBox, type NamedLine, focusIn } from "./ListBox";
import { CancelButton } from "./parts";
import { type Category, emptyText } from "./projects";
import { quoted } from "./texts";

interface Line extends NamedLine {
  formula: string;
  drawing: string;
}

interface CategoriesBoxProps {
  categories: Category[];
  onSaved: (categories: Category[]) => void;
  onClose: () => void;
}

/** R-18, V-12 : le nom de chaque catégorie dans les deux langues, sa formule, son dessin et sa place. */
export function CategoriesBox({ categories, onSaved, onClose }: CategoriesBoxProps) {
  const [lines, setLines] = useState<Line[]>(categories);
  const [drawingFor, setDrawingFor] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const change = (index: number, part: Partial<Line>) => setLines((all) => all.map((line, i) => (i === index ? { ...line, ...part } : line)));

  /** Un projet garde toujours une catégorie : la seule d'un projet ne se supprime pas. */
  const [onlyFor, setOnlyFor] = useState<Map<string, string[]>>(new Map());
  useEffect(() => {
    get<{ title: string; categories: string[] }[]>("/api/projects")
      .then((projects) => {
        const only = new Map<string, string[]>();
        for (const { title, categories: chosen } of projects) {
          if (chosen.length === 1) {
            only.set(chosen[0]!, [...(only.get(chosen[0]!) ?? []), title || "Projet sans titre"]);
          }
        }
        setOnlyFor(only);
      })
      // Sans cette liste, le serveur refuse lui-même au moment d'enregistrer.
      .catch(() => {});
  }, []);
  /** Le nom enregistré : celui de la ligne a pu changer. */
  const refusal = (removed: Category | undefined, projects: string[]) =>
    `${quoted(removed?.name.fr ?? "")} est la seule catégorie de\u00a0: ${projects.join(", ")}. Donnez-leur d’abord une autre catégorie.`;

  const drawn = drawingFor === null ? undefined : lines[drawingFor];
  if (drawingFor !== null && drawn) {
    const back = () => {
      setDrawingFor(null);
      focusIn(list, `li:nth-child(${drawingFor + 1}) .ad-dessin`);
    };
    return (
      <Dialog title="Choisir un dessin" onClose={back}>
        <p>Il remplace l’image d’un projet qui n’en a pas.</p>
        <div className="ad-dessins ad-dessins--larges">
          {Object.entries(COVERS).map(([drawing, { name }]) => (
            <button
              key={drawing}
              type="button"
              aria-label={name}
              aria-pressed={drawing === drawn.drawing}
              onClick={() => {
                change(drawingFor, { drawing });
                back();
              }}
            >
              <Cover drawing={drawing} />
            </button>
          ))}
        </div>
        <div className="ad-actions">
          <CancelButton label="Revenir" onClose={back} />
        </div>
      </Dialog>
    );
  }
  return (
    <ListBox
      title="Catégories des projets"
      layout="ad-rangee--4"
      lines={lines}
      onLines={setLines}
      newLine={() => ({ id: null, name: emptyText(), formula: "", drawing: "PLAIN" })}
      before={{
        head: <span />,
        cell: (line, i) => (
          <button
            type="button"
            className="ad-dessin"
            aria-label={`Changer le dessin de ${line.name.fr.trim() || "cette catégorie"}`}
            onClick={() => setDrawingFor(i)}
          >
            <Cover drawing={line.drawing} />
          </button>
        ),
      }}
      after={{
        head: <span>Formule</span>,
        cell: (line, i) => (
          <input
            className="ad-saisie ad-manuscrit"
            aria-label={`Formule, ligne ${i + 1}`}
            placeholder="Formule"
            value={line.formula}
            onChange={(event) => change(i, { formula: event.target.value })}
          />
        ),
      }}
      keeps={({ id }) => {
        const projects = id ? onlyFor.get(id) : undefined;
        return projects ? refusal(categories.find((category) => category.id === id), projects) : "";
      }}
      neverEmpty="Gardez au moins une catégorie."
      save={async (written) => onSaved(await post<Category[]>("/api/categories", { categories: written }))}
      explainRefusal={({ problem, uses }) =>
        problem === "ONLY_CATEGORY" ? refusal(categories.find(({ id }) => !lines.some((line) => line.id === id)), uses ?? []) : undefined
      }
      list={list}
      onClose={onClose}
    />
  );
}
