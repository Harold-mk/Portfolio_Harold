import { useEffect, useState } from "react";
import { get } from "./api";
import { type Tag, UNTITLED } from "./articles";
import { TagDrawing } from "./drawings";
import { PlusIcon } from "./icons";
import { Filters, PageLink, Title, ToDo } from "./parts";
import type { Status } from "./projects";
import { explain, fullDay } from "./texts";

export interface ArticleRow {
  id: string;
  title: string;
  tags: string[];
  status: Status;
  /** Sa première mise en ligne. */
  publishedAt: string | null;
  drawing: string | null;
}

type Filter = "ALL" | "ONLINE" | "DRAFTS";
const FILTERS: Record<Filter, string> = { ALL: "Tous", ONLINE: "En ligne", DRAFTS: "Brouillons" };
const NOTHING: Record<Filter, string> = {
  ALL: "Aucun article pour l’instant.",
  ONLINE: "Aucun article en ligne.",
  DRAFTS: "Aucun brouillon.",
};

export const NEW_ARTICLE = "/articles/nouveau";

interface ArticleListProps {
  navigate: (path: string) => void;
}

/** Articles (A-03, U-10). Une ligne ouvre l'éditeur. */
export function ArticleList({ navigate }: ArticleListProps) {
  const [rows, setRows] = useState<ArticleRow[] | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [error, setError] = useState("");
  useEffect(() => {
    void (async () => {
      try {
        const [articles, all] = await Promise.all([get<ArticleRow[]>("/api/articles"), get<Tag[]>("/api/tags")]);
        setTags(all);
        setRows(articles);
      } catch {
        setError(explain({ problem: "NETWORK" }));
      }
    })();
  }, []);
  const nameOf = (id: string) => tags.find((tag) => tag.id === id)?.name;
  const shown = (rows ?? []).filter(({ status }) => filter === "ALL" || (filter === "DRAFTS") === (status === "DRAFT"));
  return (
    <>
      <Title name="Articles">
        <button type="button" className="ad-bouton" onClick={() => navigate(NEW_ARTICLE)}>
          <PlusIcon />
          Écrire
        </button>
      </Title>
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {rows && rows.length > 0 && <Filters label="Filtrer les articles" choices={FILTERS} value={filter} onChange={setFilter} />}
      {rows && shown.length === 0 && <p className="ad-vide">{NOTHING[rows.length ? filter : "ALL"]}</p>}
      {shown.length > 0 && (
        <ul className="ad-liste">
          {shown.map((row) => (
            <li key={row.id}>
              <PageLink className="ad-ligne ad-ligne--image" to={`/articles/${row.id}`} navigate={navigate}>
                <span className="ad-vignette ad-vignette--dessin">{row.drawing && <TagDrawing drawing={row.drawing} />}</span>
                <span className="ad-ligne-nom">
                  <b>{row.title || UNTITLED}</b>
                  <small>{row.tags.map(nameOf).filter(Boolean).join(", ")}</small>
                </span>
                <small className="ad-ligne-etat">
                  <State row={row} />
                </small>
              </PageLink>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Un état, ou une date, jamais les deux. */
function State({ row }: { row: ArticleRow }) {
  if (row.status === "DRAFT") {
    return <span className="ad-etat ad-etat--brouillon">Brouillon</span>;
  }
  if (row.status === "CHANGED") {
    return <ToDo>À mettre à jour</ToDo>;
  }
  return row.publishedAt && fullDay(row.publishedAt);
}
