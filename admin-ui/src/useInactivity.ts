import { useEffect, useRef, useState } from "react";
import type { Session } from "./api";

/** Q-04 : Harold est prévenu deux minutes avant la fermeture. */
const WARNING = 2 * 60_000;
/** Attente entre deux essais quand le site ne répond pas. */
const RETRY = 15_000;
/** Un geste dans la page prolonge la session, une fois par minute au plus. */
const PAUSE = 60_000;

interface Inactivity {
  /** Heure de fermeture à montrer, ou null tant qu'il n'y a rien à dire. */
  closingAt: Date | null;
}

/**
 * Suit la fermeture pour inactivité (SEC-04). Le serveur décide seul : cet écran lui redemande l'heure
 * avant de prévenir, car un autre onglet a pu prolonger la session.
 *
 * @param refresh relit la session, sans la prolonger
 * @param extend  prolonge la session, puis la relit
 */
export function useInactivity(session: Session, refresh: () => Promise<boolean>, extend: () => Promise<boolean>): Inactivity {
  const [closingAt, setClosingAt] = useState<Date | null>(null);
  const actions = useRef({ refresh, extend });
  actions.current = { refresh, extend };

  useEffect(() => {
    const now = Date.now();
    const inactiveAt = now + (session.inactiveIn ?? 0) * 1000;
    const endsAt = now + (session.endsIn ?? 0) * 1000;
    // Après 12 heures, la session se ferme dans tous les cas : proposer de la prolonger n'aurait pas de sens.
    const warns = inactiveAt < endsAt;
    const warned = warns && inactiveAt - now <= WARNING;
    // Arrondie à la minute la plus proche : l'heure affichée n'a pas de secondes.
    setClosingAt(warned ? new Date(Math.round(inactiveAt / 60_000) * 60_000) : null);

    const next = warns && !warned ? inactiveAt - WARNING : Math.min(inactiveAt, endsAt);
    // Une seconde de plus : le serveur compte en secondes entières.
    let timer = setTimeout(() => void check(), next - now + 1000);
    let stopped = false;
    const check = async () => {
      clearTimeout(timer);
      if (!(await actions.current.refresh()) && !stopped) {
        timer = setTimeout(() => void check(), RETRY);
      }
    };
    // Un ordinateur sorti de veille a du retard : l'heure est revérifiée dès que Harold revient.
    const comeBack = () => {
      if (document.visibilityState === "visible" && Date.now() >= next) {
        void check();
      }
    };
    let extended = now;
    const act = () => {
      if (Date.now() >= next) {
        void check();
      } else if (!warned && Date.now() - extended >= PAUSE) {
        extended = Date.now();
        void actions.current.extend();
      }
    };
    document.addEventListener("visibilitychange", comeBack);
    document.addEventListener("pointerdown", act);
    document.addEventListener("keydown", act);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", comeBack);
      document.removeEventListener("pointerdown", act);
      document.removeEventListener("keydown", act);
    };
  }, [session]);

  return { closingAt };
}
