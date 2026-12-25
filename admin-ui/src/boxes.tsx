import { type ReactNode, useState } from "react";
import type { Problem } from "./api";
import { Dialog } from "./Dialog";
import { Buttons, CancelButton } from "./parts";
import { explain, time } from "./texts";
import { useSubmit } from "./useSubmit";

interface ConfirmBoxProps {
  title: string;
  verb: string;
  /** Avant une suppression. */
  focusOnCancel?: boolean;
  action: () => Promise<void>;
  /** Montre un refus ailleurs que dans la boîte. */
  onRefused?: (problem: Problem, here: (message: string) => void) => void;
  onClose: () => void;
  children: ReactNode;
}

/** Une question, puis le verbe de l'action. */
export function ConfirmBox({ title, verb, focusOnCancel, action, onRefused, onClose, children }: ConfirmBoxProps) {
  const [error, setError] = useState("");
  const { submit, busy } = useSubmit(action, (problem) => (onRefused ? onRefused(problem, setError) : setError(explain(problem))));
  return (
    <Dialog title={title} {...(focusOnCancel ? { focusOnCancel } : {})} onClose={onClose}>
      {children}
      <form noValidate onSubmit={submit}>
        {error && (
          <p className="ad-erreur" role="alert">
            {error}
          </p>
        )}
        <Buttons verb={verb} busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

interface ElsewhereProps {
  /** « Ce projet a changé ailleurs » */
  title: string;
  /** « Un autre appareil l’a modifié » */
  sentence: string;
  /** « Rouvrir le projet » */
  reopen: string;
  changedAt: string | undefined;
  onReopen: () => void;
  onOverwrite: () => void;
}

/** Deux appareils à la fois (choix 6) : rien n'est écrasé sans une deuxième question. */
export function ElsewhereBox({ title, sentence, reopen, changedAt, onReopen, onOverwrite }: ElsewhereProps) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <Dialog key="overwrite" title={"Garder votre version\u00a0?"} focusOnCancel onClose={() => setAsking(false)}>
        <p>Elle remplace celle de l’autre appareil, qui sera perdue.</p>
        <div className="ad-actions">
          <button type="button" className="ad-bouton" onClick={onOverwrite}>
            Garder ma version
          </button>
          <CancelButton label="Revenir" onClose={() => setAsking(false)} />
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog key="elsewhere" title={title} onClose={() => {}}>
      <p>
        {sentence}
        {changedAt && ` à ${time(new Date(changedAt))}`}. Votre dernière phrase, écrite ici, n’est pas enregistrée.
      </p>
      <div className="ad-actions">
        <button type="button" className="ad-bouton" onClick={onReopen}>
          {reopen}
        </button>
        <CancelButton label="Garder ma version" onClose={() => setAsking(true)} />
      </div>
    </Dialog>
  );
}

/** Le contenu n'a pas pu s'ouvrir. */
export function LoadFailure({ error, list, onRetry, onBack }: { error: string; list: string; onRetry: () => void; onBack: () => void }) {
  return (
    <main className="ad-colonne" id="contenu">
      <p className="ad-erreur" role="alert">
        {error}
      </p>
      <div className="ad-actions">
        <button type="button" className="ad-bouton" onClick={onRetry}>
          Réessayer
        </button>
        <CancelButton label={list} onClose={onBack} />
      </div>
    </main>
  );
}
