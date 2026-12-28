import { useCallback, useEffect, useRef, useState } from "react";
import { Refusal, post } from "./api";
import { ConfirmBox, LoadFailure } from "./boxes";
import { BackIcon } from "./icons";
import { type Message, initials, openMessage, purpose } from "./messages";
import { explain, fullDay, time } from "./texts";

const LIST = "/messages";

interface LetterProps {
  id: string;
  paused: boolean;
  navigate: (path: string) => void;
  onToast: (message: string) => void;
}

/** Un message se lit comme une lettre (A-09, V-08). Tout ce qu'a écrit le visiteur s'affiche comme du texte (SEC-07). */
export function Letter({ id, paused, navigate, onToast }: LetterProps) {
  const [message, setMessage] = useState<Message | null>(null);
  const [error, setError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const running = useRef(false);
  const load = useCallback(async () => {
    setError("");
    try {
      setMessage(await openMessage(id));
    } catch (failure) {
      setError(explain(failure instanceof Refusal ? failure.details : { problem: "SERVER" }));
    }
  }, [id]);
  useEffect(() => void load(), [load]);
  const name = message?.name;
  useEffect(() => {
    document.title = name ? `Message de ${name} – Administration` : "Messages – Administration";
  }, [name]);

  /** Chaque bouton dit l'état voulu, jamais « l'inverse » : deux onglets ouverts sur le même message ne se contredisent pas. */
  const change = async (action: string, state: object, done: string, back?: boolean) => {
    if (running.current) {
      return;
    }
    running.current = true;
    try {
      const changed = await post<Message>(`/api/messages/${id}/${action}`, state);
      if (back) {
        navigate(LIST);
      } else {
        setMessage(changed);
      }
      onToast(done);
    } catch (failure) {
      onToast(explain(failure instanceof Refusal ? failure.details : { problem: "SERVER" }));
    } finally {
      running.current = false;
    }
  };

  if (!message) {
    return error ? <LoadFailure error={error} list="Messages" onRetry={() => void load()} onBack={() => navigate(LIST)} /> : null;
  }
  const { archived } = message;
  const isAnswered = message.status === "ANSWERED";
  return (
    <>
      <header className="ad-barre ad-barre--message ad-noir">
        <button type="button" className="ad-action ad-retour" onClick={() => navigate(LIST)}>
          <BackIcon />
          Messages
        </button>
        <div className="ad-actions">
          <span className="ad-autres ad-actions">
            <button
              type="button"
              className="ad-action"
              onClick={() => void change("archived", { archived: !archived }, archived ? "Message désarchivé." : "Message archivé.", !archived)}
            >
              {archived ? "Désarchiver" : "Archiver"}
            </button>
            <button
              type="button"
              className="ad-action"
              onClick={() => void change("answered", { answered: !isAnswered }, isAnswered ? "Marqué comme lu." : "Marqué comme répondu.")}
            >
              {isAnswered ? "Marquer comme lu" : "Marquer comme répondu"}
            </button>
          </span>
          <a className="ad-bouton" href={replyTo(message)}>
            Répondre
          </a>
        </div>
      </header>
      <main className="ad-document ad-document--lettre" id="contenu" tabIndex={-1}>
        <article className="ad-papier">
          {(archived || isAnswered) && (
            <em className="ad-manuscrit ad-cachet">
              <span className="lu">Message </span>
              {archived ? "archivé" : "répondu"}
            </em>
          )}
          <div className="ad-expediteur">
            <span className="ad-rond" aria-hidden="true">
              {initials(message.name)}
            </span>
            <div>
              <h1>{message.name}</h1>
              <p className="ad-discret">{message.email}</p>
            </div>
          </div>
          <p className="ad-objet">
            {purpose(message)}
            <small>
              {fullDay(message.receivedAt)}, {time(new Date(message.receivedAt))}
            </small>
          </p>
          <div className="ad-lettre" lang={message.language === "en" ? "en" : undefined}>
            {message.body}
          </div>
        </article>
        <p className="ad-discret ad-fin">Effacé automatiquement le {fullDay(message.eraseAt)}.</p>
        <p className="ad-fin ad-fin--geste">
          <button type="button" className="ad-action" onClick={() => setIsDeleting(true)}>
            Supprimer
          </button>
        </p>
      </main>
      {isDeleting && !paused && (
        <ConfirmBox
          title={"Supprimer ce message\u00a0?"}
          verb="Supprimer"
          focusOnCancel
          action={async () => {
            await post(`/api/messages/${id}/delete`);
            navigate(LIST);
            onToast("Message supprimé.");
          }}
          onClose={() => setIsDeleting(false)}
        >
          <p>Cette suppression est définitive.</p>
        </ConfirmBox>
      )}
    </>
  );
}

/** V-08 : la réponse part de la messagerie de Harold. Une adresse ne peut y ajouter ni destinataire, ni texte. */
function replyTo({ email, subject, language }: Message): string {
  const prefix = language === "en" ? "Re: " : "Re\u00a0: ";
  return `mailto:${encodeURIComponent(email).replaceAll("%40", "@")}?subject=${encodeURIComponent(prefix + subject)}`;
}
