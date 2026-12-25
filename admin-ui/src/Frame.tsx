import { type MouseEvent, useEffect, useRef, useState } from "react";
import { type Session, post } from "./api";
import { Dialog } from "./Dialog";
import { BrushMark, SignatureLine } from "./drawings";
import { Settings } from "./Settings";
import { time } from "./texts";
import { useInactivity } from "./useInactivity";

/** Les sept rubriques. Un espace sépare les trois groupes du design system. */
const SECTIONS = [
  { path: "/articles", name: "Articles" },
  { path: "/projets", name: "Projets" },
  { path: "/profil", name: "Profil" },
  { path: "/pages", name: "Pages" },
  { path: "/medias", name: "Médias" },
  { path: "/messages", name: "Messages", startsGroup: true },
  { path: "/reglages", name: "Réglages", startsGroup: true },
];

export const HOME = "/articles";

export function isSection(path: string): boolean {
  return SECTIONS.some((section) => section.path === path);
}

interface FrameProps {
  session: Session;
  /** Le site ne répond plus. Le message reste jusqu'à la prochaine réponse. */
  failure: string;
  path: string;
  navigate: (path: string) => void;
  refresh: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onPasswordChanged: () => Promise<void>;
  onBlocked: (until: string) => void;
}

/** Le cadre de l'administration : le menu, puis la rubrique ouverte. */
export function Frame({ session, failure, path, navigate, refresh, onSignOut, onPasswordChanged, onBlocked }: FrameProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState("");
  const main = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const section = SECTIONS.find((candidate) => candidate.path === path) ?? SECTIONS[0]!;

  const extend = async () => {
    await post("/api/session/extend").catch(() => {});
    return refresh();
  };
  const { closingAt } = useInactivity(session, refresh, extend);
  const stay = async () => {
    if (await extend()) {
      setToast("Session prolongée.");
    }
  };

  useEffect(() => {
    document.title = `${section.name} – Administration`;
  }, [section]);
  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menuOpen) {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  const open = (event: MouseEvent<HTMLAnchorElement>, target: string) => {
    // Un nouvel onglet demandé par Harold reste un nouvel onglet.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    setMenuOpen(false);
    navigate(target);
    main.current?.focus({ preventScroll: true });
    scrollTo({ top: 0, behavior: "instant" });
  };
  const signature = (
    <a className="ad-signature" href={HOME} aria-label="Harold, administration" onClick={(event) => open(event, HOME)}>
      Harold
      <SignatureLine />
    </a>
  );
  const links = SECTIONS.map(({ path: target, name, startsGroup }) => (
    <a
      key={target}
      href={target}
      className={startsGroup ? "ad-nav-groupe" : undefined}
      aria-current={target === section.path ? "page" : undefined}
      onClick={(event) => open(event, target)}
    >
      {target === section.path && <BrushMark />}
      <span>{name}</span>
    </a>
  ));

  return (
    <div className="ad-cadre">
      <a className="saut" href="#contenu">
        Aller au contenu
      </a>
      <aside className="ad-lateral ad-noir">
        {signature}
        <nav className="ad-nav" aria-label="Rubriques">
          {links}
        </nav>
        <div className="ad-nav-bas">
          <BottomLinks onSignOut={onSignOut} />
        </div>
      </aside>
      <header className="ad-haut ad-noir">
        {signature}
        <button type="button" aria-expanded={menuOpen} aria-controls="menu" ref={menuButton} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? "Fermer" : "Menu"}
        </button>
        <nav className={`ad-nav ${menuOpen ? "ad-visible" : ""}`} id="menu" aria-label="Rubriques">
          {links}
          <hr />
          <BottomLinks onSignOut={onSignOut} />
        </nav>
      </header>
      <main className="ad-colonne" id="contenu" tabIndex={-1} ref={main}>
        <div className="ad-titre">
          <h1>{section.name}</h1>
        </div>
        {section.path === "/reglages" && (
          <Settings paused={closingAt !== null} onToast={setToast} onPasswordChanged={onPasswordChanged} onBlocked={onBlocked} />
        )}
      </main>
      {closingAt && (
        <Dialog title={"Toujours là\u00a0?"} onClose={stay}>
          <p>Sans réponse, votre session se ferme à {time(closingAt)}.</p>
          {failure && (
            <p className="ad-erreur" role="alert">
              {failure}
            </p>
          )}
          <div className="ad-actions">
            <button type="button" className="ad-bouton" onClick={stay}>
              Rester connecté
            </button>
            <button type="button" className="ad-action" onClick={onSignOut}>
              Se déconnecter
            </button>
          </div>
        </Dialog>
      )}
      <p className={`ad-avis ${failure || toast ? "ad-visible" : ""}`} role="status">
        {failure || toast}
      </p>
    </div>
  );
}

function BottomLinks({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    // Les deux menus, celui de l'ordinateur et celui du téléphone, montrent toujours le même mode.
    const follow = () => setDark(isDark());
    document.addEventListener("themechange", follow);
    return () => document.removeEventListener("themechange", follow);
  }, []);
  return (
    <>
      <a href={document.documentElement.dataset.site} target="_blank" rel="noopener">
        Voir le site
      </a>
      <button type="button" onClick={toggleTheme}>
        {dark ? "Mode clair" : "Mode sombre"}
      </button>
      <button type="button" onClick={onSignOut}>
        Se déconnecter
      </button>
    </>
  );
}

function isDark(): boolean {
  const theme = document.documentElement.dataset.theme;
  return theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Q-06 : le choix reste dans le navigateur, relu par preferences.js avant l'affichage. */
function toggleTheme(): void {
  const theme = isDark() ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem("theme", theme);
  } catch {
    // Stockage refusé : le choix vaut pour cette page seulement.
  }
  document.dispatchEvent(new Event("themechange"));
}
