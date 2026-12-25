import { useEffect, useState } from "react";
import { get } from "./api";
import { Thumbnail } from "./drawings";
import { PlusIcon } from "./icons";
import { Filters, PageLink, Title, ToDo } from "./parts";
import type { Category, Status } from "./projects";
import { capitalized, explain, monthAndYear } from "./texts";

export interface Row {
  id: string;
  title: string;
  categories: string[];
  status: Status;
  month: string;
  homePlace: number;
  image: string | null;
  drawing: string;
}

type Filter = "ALL" | "ONLINE" | "DRAFTS";
const FILTERS: Record<Filter, string> = { ALL: "Tous", ONLINE: "En ligne", DRAFTS: "Brouillons" };
const NOTHING: Record<Filter, string> = {
  ALL: "Aucun projet pour l’instant.",
  ONLINE: "Aucun projet en ligne.",
  DRAFTS: "Aucun brouillon.",
};

export const NEW_PROJECT = "/projets/nouveau";

/** Projets (A-03, U-10). Une ligne ouvre l'éditeur. */
export function ProjectList({ navigate }: { navigate: (path: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [error, setError] = useState("");
  useEffect(() => {
    void (async () => {
      try {
        const [projects, all] = await Promise.all([get<Row[]>("/api/projects"), get<Category[]>("/api/categories")]);
        setCategories(all);
        setRows(projects);
      } catch {
        setError(explain({ problem: "NETWORK" }));
      }
    })();
  }, []);
  const nameOf = (id: string) => categories.find((category) => category.id === id)?.name.fr;
  const shown = (rows ?? []).filter(({ status }) => filter === "ALL" || (filter === "DRAFTS") === (status === "DRAFT"));
  return (
    <>
      <Title name="Projets">
        <button type="button" className="ad-bouton" onClick={() => navigate(NEW_PROJECT)}>
          <PlusIcon />
          Ajouter
        </button>
      </Title>
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {rows && rows.length > 0 && <Filters label="Filtrer les projets" choices={FILTERS} value={filter} onChange={setFilter} />}
      {rows && shown.length === 0 && <p className="ad-vide">{NOTHING[rows.length ? filter : "ALL"]}</p>}
      {shown.length > 0 && (
        <ul className="ad-liste">
          {shown.map((row) => (
            <li key={row.id}>
              <PageLink className="ad-ligne ad-ligne--image" to={`/projets/${row.id}`} navigate={navigate}>
                <Thumbnail image={row.image} drawing={row.drawing} />
                <span className="ad-ligne-nom">
                  <b>
                    {row.title || "Projet sans titre"}
                    {row.homePlace > 0 && <span className="ad-place">Accueil {row.homePlace}</span>}
                  </b>
                  <small>{row.categories.map(nameOf).filter(Boolean).join(", ")}</small>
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
function State({ row }: { row: Row }) {
  if (row.status === "DRAFT") {
    return <span className="ad-etat ad-etat--brouillon">Brouillon</span>;
  }
  if (row.status === "CHANGED") {
    return <ToDo>À mettre à jour</ToDo>;
  }
  return capitalized(monthAndYear(row.month));
}
