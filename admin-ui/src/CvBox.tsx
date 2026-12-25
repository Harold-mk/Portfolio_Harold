import { useRef, useState } from "react";
import { Refusal, upload } from "./api";
import { Dialog } from "./Dialog";
import { useFilePicker } from "./Media";
import { CancelButton, Progress, percent } from "./parts";
import { explainFile, fullDay, size } from "./texts";

export interface Cv {
  name: string;
  weight: number;
  addedAt: string;
}

/** Le CV (A-05). Un fichier refusé ne remplace jamais l'ancien. */
export function CvBox({ cv, onChanged, onClose }: { cv: Cv | null; onChanged: (cv: Cv) => void; onClose: () => void }) {
  const [sending, setSending] = useState<{ name: string; share: number } | null>(null);
  const [error, setError] = useState("");
  const stop = useRef<AbortController>(null);
  const cancel = () => {
    stop.current?.abort();
    setSending(null);
  };
  const picker = useFilePicker("application/pdf", async ([file]) => {
    const name = file!.name;
    const refuse = (failure: unknown) => setError(explainFile(failure, name, cv !== null));
    setError("");
    if (file!.size > 10 * 1024 * 1024) {
      refuse(new Refusal({ problem: "TOO_HEAVY", count: file!.size }));
      return;
    }
    const control = new AbortController();
    stop.current = control;
    setSending({ name, share: 0 });
    try {
      onChanged(await upload<Cv>("/api/cv", file!, (share) => setSending({ name, share }), control.signal));
    } catch (failure) {
      if (control.signal.aborted) {
        return;
      }
      refuse(failure);
    }
    setSending(null);
  });
  const close = () => {
    cancel();
    onClose();
  };
  return (
    <Dialog title="CV" onClose={close}>
      <p>{cv ? `${cv.name}, ${size(cv.weight)}, ajouté le ${fullDay(cv.addedAt)}.` : "Un PDF, 10\u00a0Mo au plus. Il se télécharge depuis la page À propos."}</p>
      {sending && (
        <div className="ad-suivi" role="status">
          <span>
            {sending.name} <small>{sending.share < 1 ? percent(sending.share) : "Contrôle"}</small>
          </span>
          <Progress name={sending.name} share={sending.share} />
        </div>
      )}
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {picker.element}
      <div className="ad-actions">
        {sending ? (
          <CancelButton label="Annuler l’envoi" onClose={cancel} />
        ) : (
          <>
            <button type="button" className="ad-bouton" onClick={picker.open}>
              {cv ? "Remplacer" : "Ajouter"}
            </button>
            {cv && (
              <a className="ad-action" href="/api/cv/file" target="_blank" rel="noopener">
                Ouvrir
              </a>
            )}
            <CancelButton label="Fermer" onClose={close} />
          </>
        )}
      </div>
    </Dialog>
  );
}
