import { useEffect, useRef, useState } from "react";
import { get, post } from "./api";
import type { ArticleRow } from "./ArticleList";
import { type Tag, UNTITLED } from "./articles";
import { Dialog } from "./Dialog";
import { TAG_DRAWINGS, TagDrawing } from "./drawings";
import { ListBox, type NamedLine, focusIn } from "./ListBox";
import { CancelButton } from "./parts";
import { emptyText } from "./projects";
import { quoted } from "./texts";

interface Line extends NamedLine {
  drawing: string;
}

interface TagsBoxProps {
  tags: Tag[];
  onSaved: (tags: Tag[]) => void;
  onClose: () => void;
}

/** B-03 : le nom de chaque étiquette du blog, son dessin et sa place. Elles restent en français, comme les articles. */
export function TagsBox({ tags, onSaved, onClose }: TagsBoxProps) {
  const [lines, setLines] = useState<Line[]>(() => tags.map(({ id, name, drawing }) => ({ id, name: { fr: name, en: "" }, drawing })));
  const [drawingFor, setDrawingFor] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);

  /** Un article garde toujours une étiquette : la seule d'un article ne se supprime pas. */
  const [onlyFor, setOnlyFor] = useState<Map<string, string[]>>(new Map());
  useEffect(() => {
    get<ArticleRow[]>("/api/articles")
      .then((articles) => {
        const only = new Map<string, string[]>();
        for (const { title, tags: chosen } of articles) {
          if (chosen.length === 1) {
            only.set(chosen[0]!, [...(only.get(chosen[0]!) ?? []), title || UNTITLED]);
          }
        }
        setOnlyFor(only);
      })
      // Sans cette liste, le serveur refuse lui-même au moment d'enregistrer.
      .catch(() => {});
  }, []);
  /** Le nom enregistré : celui de la ligne a pu changer. */
  const refusal = (removed: Tag | undefined, articles: string[]) =>
    `${quoted(removed?.name ?? "")} est la seule étiquette de ${articles.map(quoted).join(", ")}. Donnez-en d’abord une autre à ${articles.length > 1 ? "ces articles" : "cet article"}.`;

  const drawn = drawingFor === null ? undefined : lines[drawingFor];
  if (drawingFor !== null && drawn) {
    const back = () => {
      setDrawingFor(null);
      focusIn(list, `li:nth-child(${drawingFor + 1}) .ad-dessin`);
    };
    return (
      <Dialog title="Choisir un dessin" onClose={back}>
        <p>Il accompagne les articles de cette étiquette dans les listes.</p>
        <div className="ad-dessins">
          {Object.entries(TAG_DRAWINGS).map(([drawing, name]) => (
            <button
              key={drawing}
              type="button"
              aria-label={name}
              aria-pressed={drawing === drawn.drawing}
              onClick={() => {
                setLines((all) => all.map((line, i) => (i === drawingFor ? { ...line, drawing } : line)));
                back();
              }}
            >
              <TagDrawing drawing={drawing} />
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
      title="Étiquettes du blog"
      layout="ad-rangee--1"
      french
      lines={lines}
      onLines={setLines}
      newLine={() => ({ id: null, name: emptyText(), drawing: "LEARNING" })}
      before={{
        head: <span />,
        cell: (line, i) => (
          <button
            type="button"
            className="ad-dessin"
            aria-label={`Changer le dessin de ${line.name.fr.trim() || "cette étiquette"}`}
            onClick={() => setDrawingFor(i)}
          >
            <TagDrawing drawing={line.drawing} />
          </button>
        ),
      }}
      keeps={({ id }) => {
        const articles = id ? onlyFor.get(id) : undefined;
        return articles ? refusal(tags.find((tag) => tag.id === id), articles) : "";
      }}
      refuses={(written) => (written.length ? "" : "Gardez au moins une étiquette.")}
      save={async (written) =>
        onSaved(await post<Tag[]>("/api/tags", { tags: written.map(({ id, name, drawing }) => ({ id, name: name.fr, drawing })) }))
      }
      explainRefusal={({ problem, uses }) =>
        problem === "ONLY_TAG" ? refusal(tags.find(({ id }) => !lines.some((line) => line.id === id)), uses ?? []) : undefined
      }
      list={list}
      onClose={onClose}
    />
  );
}
