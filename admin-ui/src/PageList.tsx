import { useEffect, useState } from "react";
import { get } from "./api";
import { PAGES, type PageId, type PageStatus } from "./pages";
import { PageLink, Title, ToDo } from "./parts";
import { explain } from "./texts";

interface Row {
  id: PageId;
  /** Le titre écrit en haut de la page. */
  title: string;
  status: PageStatus;
}

/** Pages (A-03) : les textes de chaque page du site. */
export function PageList({ navigate }: { navigate: (path: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    get<Row[]>("/api/pages")
      .then(setRows)
      .catch(() => setError(explain({ problem: "NETWORK" })));
  }, []);
  return (
    <>
      <Title name="Pages" />
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <ul className="ad-liste">
          {rows.map(({ id, title, status }) => (
            <li key={id}>
              <PageLink className="ad-ligne" to={PAGES[id].path} navigate={navigate}>
                <span className="ad-ligne-nom">
                  <b>{PAGES[id].name}</b>
                  {title && <small>{title}</small>}
                </span>
                <small className="ad-ligne-etat">
                  <State status={status} />
                </small>
              </PageLink>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function State({ status }: { status: PageStatus }) {
  switch (status) {
    case "TO_WRITE":
      return <span className="ad-etat ad-etat--brouillon">À écrire</span>;
    case "TO_TRANSLATE":
      return <ToDo>À traduire</ToDo>;
    case "CHANGED":
      return <ToDo>À mettre à jour</ToDo>;
    case "ONLINE":
      return null;
  }
}
