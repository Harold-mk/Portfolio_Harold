import { lazy, useEffect, useRef, useState } from "react";
import { type Session, post } from "./api";
import { ArticleList, NEW_ARTICLE } from "./ArticleList";
import { Dialog } from "./Dialog";
import { BrushMark, SignatureLine } from "./drawings";
import { Letter } from "./Letter";
import { LoadingEditor } from "./LoadingEditor";
import { Media } from "./Media";
import { MessageList } from "./MessageList";
import { unreadMessages } from "./messages";
import { PageEditor } from "./PageEditor";
import { PageList } from "./PageList";
import { pageAt } from "./pages";
import { PageLink } from "./parts";
import { Profile } from "./Profile";
import { ProjectEditor } from "./ProjectEditor";
import { NEW_PROJECT, ProjectList } from "./ProjectList";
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

const PROJECT = /^\/projets\/([^/]+)$/;
const ARTICLE = /^\/articles\/([^/]+)$/;
const MESSAGE = /^\/messages\/([^/]+)$/;

/** L'éditeur d'un article et ses formules pèsent lourd : ils n'arrivent qu'à l'ouverture d'un article (choix 14 de la fiche 6). */
const ArticleEditor = lazy(() => import("./ArticleEditor").then((loaded) => ({ default: loaded.ArticleEditor })));

/** Une adresse de l'administration : une rubrique, un contenu ouvert dans son éditeur, ou un message. */
export function isSection(path: string): boolean {
  return SECTIONS.some((section) => section.path === path) || PROJECT.test(path) || ARTICLE.test(path) || MESSAGE.test(path) || pageAt(path) !== undefined;
}

interface FrameProps {
  session: Session;
  /** Le site ne répond plus. Le message reste jusqu'à la prochaine réponse. */
  failure: string;
  path: string;
  /** Change à chaque page ouverte : l'éditeur repart alors de zéro. */
  visit: number;
  navigate: (path: string, replace?: boolean) => void;
  refresh: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onPasswordChanged: () => Promise<void>;
  onBlocked: (until: string) => void;
}

/** Le cadre de l'administration : le menu, puis la rubrique ouverte. */
export function Frame({ session, failure, path, visit, navigate, refresh, onSignOut, onPasswordChanged, onBlocked }: FrameProps) {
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

  const project = PROJECT.exec(path)?.[1];
  const article = ARTICLE.exec(path)?.[1];
  const page = pageAt(path);
  const message = MESSAGE.exec(path)?.[1];
  const isOpened = Boolean(project ?? article ?? page ?? message);
  useEffect(() => {
    if (!isOpened) {
      document.title = `${section.name} – Administration`;
    }
  }, [section, isOpened]);
  // Le nombre de messages non lus se relit à chaque changement de page. Sans réponse, le dernier nombre reste.
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    unreadMessages().then(setUnread, () => {});
  }, [path]);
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

  const open = (target: string, replace?: boolean) => {
    navigate(target, replace);
    if (replace) {
      return;
    }
    setMenuOpen(false);
    main.current?.focus({ preventScroll: true });
    scrollTo({ top: 0, behavior: "instant" });
  };
  const signature = (
    <PageLink className="ad-signature" to={HOME} label="Harold, administration" navigate={open}>
      Harold
      <SignatureLine />
    </PageLink>
  );
  const links = SECTIONS.map(({ path: target, name, startsGroup }) => (
    <PageLink key={target} to={target} className={startsGroup ? "ad-nav-groupe" : undefined} current={target === section.path} navigate={open}>
      {target === section.path && <BrushMark />}
      <span>{name}</span>
      {target === "/messages" && unread > 0 && (
        <small>
          {unread}
          <span className="lu"> non lu{unread > 1 && "s"}</span>
        </small>
      )}
    </PageLink>
  ));
  const paused = closingAt !== null;
  const frame = (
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
      <main className="ad-colonne ad-depot" id="contenu" tabIndex={-1} ref={main}>
        {section.path === "/medias" ? (
          <Media paused={paused} onToast={setToast} />
        ) : section.path === "/articles" ? (
          <ArticleList navigate={open} />
        ) : section.path === "/projets" ? (
          <ProjectList navigate={open} />
        ) : section.path === "/profil" ? (
          <Profile paused={paused} onToast={setToast} />
        ) : section.path === "/pages" ? (
          <PageList navigate={open} />
        ) : section.path === "/messages" ? (
          <MessageList navigate={open} />
        ) : (
          <Settings paused={paused} onToast={setToast} onPasswordChanged={onPasswordChanged} onBlocked={onBlocked} />
        )}
      </main>
    </div>
  );

  return (
    <>
      {project ? (
        <ProjectEditor key={visit} id={path === NEW_PROJECT ? null : project} paused={paused} navigate={open} onToast={setToast} />
      ) : article ? (
        <LoadingEditor list="Articles" onBack={() => open(HOME)}>
          <ArticleEditor key={visit} id={path === NEW_ARTICLE ? null : article} paused={paused} navigate={open} onToast={setToast} />
        </LoadingEditor>
      ) : page ? (
        <PageEditor key={visit} id={page} paused={paused} navigate={open} onToast={setToast} />
      ) : message ? (
        <Letter key={visit} id={message} paused={paused} navigate={open} onToast={setToast} />
      ) : (
        frame
      )}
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
    </>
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
