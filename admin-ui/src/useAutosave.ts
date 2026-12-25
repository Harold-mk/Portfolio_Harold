import { useCallback, useEffect, useRef, useState } from "react";
import { type Problem, Refusal, refreshSession } from "./api";
import { hold, release } from "./held";

/** Le texte part à chaque pause de la frappe, sans attendre plus de quelques secondes. */
const PAUSE = 700;
const LONGEST_WAIT = 4000;
const RETRY = 5000;

export type Saving = "SAVED" | "SAVING" | "UNSAVED";

interface Autosave {
  saving: Saving;
  /** Pourquoi le texte n'est pas enregistré. */
  problem: Problem | null;
  /** À appeler après chaque changement. */
  changed: () => void;
  /** L'heure du dernier enregistrement. */
  savedAt: Date | null;
  /** Enregistre tout de suite. Répond non si c'est impossible. */
  flush: () => Promise<boolean>;
  /** Abandonne ce qui n'est pas enregistré. */
  forget: () => void;
}

/**
 * Enregistre un contenu pendant l'écriture (A-06). Une panne garde le texte dans la page, puis l'essai recommence.
 *
 * @param save envoie la version la plus récente du contenu
 */
export function useAutosave(save: () => Promise<void>): Autosave {
  const [saving, setSaving] = useState<Saving>("SAVED");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const latest = useRef(save);
  latest.current = save;
  const state = useRef({ dirty: false, running: null as Promise<boolean> | null, timer: 0, since: 0, failed: "" });

  const flush = useCallback(async (): Promise<boolean> => {
    const current = state.current;
    clearTimeout(current.timer);
    current.timer = 0;
    // Un envoi est en route : le suivant attend sa réponse, qui porte le numéro de version.
    while (current.running) {
      if (!(await current.running)) {
        return false;
      }
    }
    if (!current.dirty) {
      return true;
    }
    const attempt = async () => {
      current.dirty = false;
      current.since = 0;
      setSaving("SAVING");
      try {
        await latest.current();
        if (current.failed) {
          setProblem(null);
          // Une reconnexion dans un autre onglet a ouvert une nouvelle session : ses heures ont changé.
          if (current.failed === "SESSION") {
            refreshSession();
          }
          current.failed = "";
        }
        if (!current.dirty) {
          release();
          setSaving("SAVED");
          setSavedAt(new Date());
        }
        return true;
      } catch (error) {
        const details = error instanceof Refusal ? error.details : { problem: "SERVER" };
        current.dirty = true;
        current.failed = details.problem;
        setProblem(details);
        setSaving("UNSAVED");
        // Une panne passe seule. Un refus attend une réponse ou un changement de Harold.
        if (["NETWORK", "SERVER", "SESSION"].includes(details.problem)) {
          current.timer = window.setTimeout(() => void flush(), RETRY);
        }
        return false;
      } finally {
        current.running = null;
      }
    };
    current.running = attempt();
    return current.running;
  }, []);

  const forget = useCallback(() => {
    const current = state.current;
    clearTimeout(current.timer);
    Object.assign(current, { dirty: false, timer: 0, since: 0, failed: "" });
    release();
    setProblem(null);
    setSaving("SAVED");
  }, []);

  const changed = useCallback(() => {
    const current = state.current;
    current.dirty = true;
    hold(flush);
    if (current.failed) {
      // L'essai suivant est déjà prévu après une panne. Après un refus, le nouveau texte se propose seul, sauf face à un autre appareil.
      if (current.failed === "CHANGED_ELSEWHERE" || current.timer) {
        return;
      }
    }
    setSaving("SAVING");
    const now = Date.now();
    current.since ||= now;
    clearTimeout(current.timer);
    current.timer = window.setTimeout(() => void flush(), Math.max(0, Math.min(PAUSE, current.since + LONGEST_WAIT - now)));
  }, [flush]);

  useEffect(() => {
    const current = state.current;
    const retry = () => {
      if (current.failed && current.failed !== "CHANGED_ELSEWHERE") {
        void flush();
      }
    };
    const comeBack = () => document.visibilityState === "visible" && retry();
    // Le navigateur demande une confirmation avant de fermer l'onglet.
    const warn = (event: BeforeUnloadEvent) => {
      if (current.dirty || current.running) {
        event.preventDefault();
      }
    };
    // L'onglet passe derrière : sur un téléphone, il peut ne jamais revenir.
    const leave = () => document.visibilityState === "hidden" && current.dirty && !current.failed && void flush();
    addEventListener("online", retry);
    document.addEventListener("visibilitychange", comeBack);
    document.addEventListener("visibilitychange", leave);
    addEventListener("beforeunload", warn);
    return () => {
      removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", comeBack);
      document.removeEventListener("visibilitychange", leave);
      removeEventListener("beforeunload", warn);
      clearTimeout(current.timer);
      release();
    };
  }, [flush]);

  return { saving, savedAt, problem, changed, flush, forget };
}
