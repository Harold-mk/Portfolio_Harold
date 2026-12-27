import type { MouseEvent, ReactNode } from "react";
import { UnderLine } from "./drawings";

/** Le titre d'une rubrique, et son bouton à droite. */
export function Title({ name, children }: { name: string; children?: ReactNode }) {
  return (
    <div className="ad-titre">
      <h1>{name}</h1>
      {children}
    </div>
  );
}

/** R-10 : ce lien dit au site que ce navigateur est celui de Harold. Ses visites n'y sont plus comptées. */
export function SiteLink({ className }: { className?: string }) {
  return (
    <a href={`${document.documentElement.dataset.site}/#sans-compter`} className={className} target="_blank" rel="noopener">
      Voir le site
    </a>
  );
}

interface PageLinkProps {
  to: string;
  className?: string | undefined;
  label?: string;
  /** La rubrique ouverte. */
  current?: boolean;
  navigate: (path: string) => void;
  children: ReactNode;
}

/** Un lien d'une page à l'autre de l'administration, sans la recharger. */
export function PageLink({ to, className, label, current, navigate, children }: PageLinkProps) {
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    // Un nouvel onglet demandé par Harold reste un nouvel onglet.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} className={className} aria-label={label} aria-current={current ? "page" : undefined} onClick={open}>
      {children}
    </a>
  );
}

interface FiltersProps<T extends string> {
  label: string;
  choices: Record<T, ReactNode>;
  value: T;
  onChange: (value: T) => void;
}

/** Des mots à la suite, un seul choisi. */
export function Filters<T extends string>({ label, choices, value, onChange }: FiltersProps<T>) {
  return (
    <div className="ad-filtres" role="group" aria-label={label}>
      {(Object.keys(choices) as T[]).map((choice) => (
        <button key={choice} type="button" aria-pressed={choice === value} onClick={() => onChange(choice)}>
          <span>
            {choices[choice]}
            {choice === value && <UnderLine />}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Un point bleu et son mot : il reste quelque chose à faire. */
export function ToDo({ children }: { children: ReactNode }) {
  return (
    <span className="ad-etat ad-etat--modifie">
      <span className="ad-point" aria-hidden="true" />
      {children}
    </span>
  );
}

/** Une ligne qui ouvre une boîte. */
export function Line({ name, value, onOpen }: { name: string; value: ReactNode; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="ad-ligne" onClick={onOpen}>
        <b>{name}</b>
        <small>{value}</small>
      </button>
    </li>
  );
}

export function CancelButton({ onClose, label = "Annuler" }: { onClose: () => void; label?: string }) {
  return (
    <button type="button" className="ad-action" onClick={onClose}>
      {label}
    </button>
  );
}

/** Le bas d'un formulaire : le verbe, « Annuler », puis une troisième action à droite. */
export function Buttons({ verb, busy, onClose, children }: { verb: string; busy: boolean; onClose: () => void; children?: ReactNode }) {
  return (
    <div className="ad-actions">
      <button className="ad-bouton" aria-disabled={busy}>
        {verb}
      </button>
      <CancelButton onClose={onClose} />
      {children}
    </div>
  );
}

/** Ce qui reste d'un envoi : un trait bleu qui avance. */
export function Progress({ name, share }: { name: string; share: number }) {
  const percent = Math.round(share * 100);
  return (
    <span className="ad-avance" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <i style={{ width: `${percent}%` }} />
    </span>
  );
}

/** « 48 % », avec son espace insécable. */
export function percent(share: number): string {
  return `${Math.round(share * 100)}\u00a0%`;
}
