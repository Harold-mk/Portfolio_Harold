import { useEffect, useRef, useState } from "react";
import { get } from "./api";
import { type MessageRow, initials, purpose, shortDay } from "./messages";
import { Filters, PageLink, Title } from "./parts";
import { explain } from "./texts";

type Filter = "ALL" | "UNREAD" | "ANSWERED" | "ARCHIVED";
const FILTERS: Record<Filter, string> = { ALL: "Tous", UNREAD: "Non lus", ANSWERED: "Répondus", ARCHIVED: "Archivés" };

const STEP = 50;

interface Rows {
  messages: MessageRow[];
  /** Il en reste de plus anciens. */
  more: boolean;
  /** Aucun message, même archivé. */
  none: boolean;
}

/** En revenant d'un message, Harold retrouve la liste comme il l'avait laissée. */
const left: { filter: Filter; count: number } = { filter: "ALL", count: STEP };

/** Messages (A-09, U-12). Une ligne ouvre la lettre. */
export function MessageList({ navigate }: { navigate: (path: string) => void }) {
  const [shown, setShown] = useState({ ...left });
  const [rows, setRows] = useState<Rows | null>(null);
  const [error, setError] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const firstNew = useRef<number | null>(null);
  useEffect(() => {
    Object.assign(left, shown);
    // Un filtre choisi pendant le chargement du précédent : seule la dernière réponse compte.
    let isLate = false;
    get<Rows>(`/api/messages?filter=${shown.filter}&count=${shown.count}`)
      .then((received) => {
        if (!isLate) {
          setRows(received);
          setError("");
        }
      })
      .catch(() => !isLate && setError(explain({ problem: "NETWORK" })));
    return () => {
      isLate = true;
    };
  }, [shown]);
  useEffect(() => {
    // Le bouton descend, ou disparaît : le clavier continue au premier message ajouté.
    if (firstNew.current !== null) {
      list.current?.querySelector<HTMLElement>(`li:nth-child(${firstNew.current + 1}) a`)?.focus({ preventScroll: true });
      firstNew.current = null;
    }
  }, [rows]);
  return (
    <>
      <Title name="Messages" />
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {rows && !rows.none && <Filters label="Filtrer les messages" choices={FILTERS} value={shown.filter} onChange={(filter) => setShown({ filter, count: STEP })} />}
      {rows && !rows.messages.length && <p className="ad-vide">{rows.none ? "Aucun message pour l’instant." : "Aucun message ici."}</p>}
      {rows && rows.messages.length > 0 && (
        <ul className="ad-liste" ref={list}>
          {rows.messages.map((message) => (
            <li key={message.id}>
              <Row message={message} navigate={navigate} />
            </li>
          ))}
        </ul>
      )}
      {rows?.more && (
        <p className="ad-pied-liste">
          <button
            type="button"
            className="ad-action"
            onClick={() => {
              firstNew.current = rows.messages.length;
              setShown({ ...shown, count: shown.count + STEP });
            }}
          >
            Afficher plus de messages
          </button>
        </p>
      )}
    </>
  );
}

function Row({ message, navigate }: { message: MessageRow; navigate: (path: string) => void }) {
  const isUnread = message.status === "UNREAD";
  return (
    <PageLink className={`ad-ligne ad-ligne--image ad-ligne--message ${isUnread ? "ad-ligne--neuve" : ""}`} to={`/messages/${message.id}`} navigate={navigate}>
      <span className={`ad-rond ${isUnread ? "ad-rond--neuf" : ""}`} aria-hidden="true">
        {initials(message.name)}
      </span>
      <span className="ad-ligne-nom">
        <b>
          {message.name}
          {isUnread && <span className="lu">, non lu</span>}
        </b>
        <small>{purpose(message)}</small>
      </span>
      <small className="ad-ligne-etat">{message.status === "ANSWERED" ? "Répondu" : shortDay(message.receivedAt)}</small>
    </PageLink>
  );
}
