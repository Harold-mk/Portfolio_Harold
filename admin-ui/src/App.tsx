import { useCallback, useEffect, useRef, useState } from "react";
import { AccessLink, ExpiredLink } from "./AccessLink";
import { type Closing, type Session, loadSession, post, whenSessionIsLost } from "./api";
import { Frame, HOME, isSection } from "./Frame";
import { canLeave, isHeld } from "./held";
import { SignIn } from "./SignIn";
import { explain } from "./texts";

const SIGN_IN = "/connexion";
const ACCESS_LINK = "/acces";

const CLOSED: Record<Closing, string> = {
  INACTIVITY: "Votre session s’est fermée après 30 minutes sans activité.",
  TOO_LONG: "Votre session s’est fermée après 12 heures.",
  ACCESS_CHANGED: "Vos accès ont changé. Connectez-vous avec les nouveaux.",
};

/** Le jeton du lien quitte aussitôt la barre d'adresse et l'historique du navigateur. */
function takeLinkToken(): string {
  const token = location.pathname === ACCESS_LINK ? location.hash.slice(1) : "";
  if (token) {
    history.replaceState(null, "", ACCESS_LINK);
  }
  return token;
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [path, setPath] = useState(location.pathname);
  const [notice, setNotice] = useState("");
  const [expired, setExpired] = useState(false);
  const [failure, setFailure] = useState("");
  const [blockedUntil, setBlockedUntil] = useState("");
  const started = useRef(false);
  const shown = useRef(path);
  shown.current = path;

  /** Change à chaque page ouverte. Une adresse seulement corrigée garde la même page. */
  const [visit, setVisit] = useState(0);
  const go = useCallback((target: string, replace = false) => {
    history[replace ? "replaceState" : "pushState"](null, "", target);
    setPath(location.pathname);
    if (!replace) {
      setVisit((count) => count + 1);
    }
  }, []);

  /** Relit la session et montre l'écran qui convient. Répond non si le site est injoignable. */
  const refresh = useCallback(async (): Promise<boolean> => {
    try {
      const current = await loadSession();
      // Un texte attend encore d'être enregistré : sa page reste ouverte, et dit elle-même que la session est fermée.
      if (current.step !== "SIGNED_IN" && isHeld()) {
        return true;
      }
      if (current.closing) {
        setNotice(CLOSED[current.closing]);
      }
      setSession(current);
      setFailure("");
      return true;
    } catch {
      setFailure(explain({ problem: "NETWORK" }));
      return false;
    }
  }, []);

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    whenSessionIsLost(() => void refresh());
    const token = takeLinkToken();
    void (async () => {
      if (token) {
        try {
          await loadSession();
          await post("/api/access-link", { token });
        } catch {
          setExpired(true);
        }
      }
      await refresh();
    })();
  }, [refresh]);

  useEffect(() => {
    const follow = async () => {
      const target = location.pathname;
      if (target === shown.current) {
        return;
      }
      if (await canLeave()) {
        setPath(target);
        setVisit((count) => count + 1);
      } else {
        history.pushState(null, "", shown.current);
      }
    };
    // Un nouveau lien collé dans le même onglet change seulement la fin de l'adresse : la page se recharge pour le lire.
    const readLink = () => location.pathname === ACCESS_LINK && location.hash.length > 1 && location.reload();
    addEventListener("popstate", follow);
    addEventListener("hashchange", readLink);
    return () => {
      removeEventListener("popstate", follow);
      removeEventListener("hashchange", readLink);
    };
  }, []);

  // L'adresse suit l'étape : la page de connexion sans session, une rubrique avec.
  const step = session?.step;
  useEffect(() => {
    if (step === "SIGNED_IN" && !isSection(path)) {
      go(HOME, true);
    } else if ((step === "SIGNED_OUT" || step === "CODE") && !expired && path !== SIGN_IN) {
      go(SIGN_IN, true);
    } else if (step === "ACCESS_LINK" && path !== ACCESS_LINK) {
      go(ACCESS_LINK, true);
    }
  }, [step, path, expired, go]);

  /** Revient à la première étape. Une connexion commencée est abandonnée sur le serveur aussi. */
  const restart = useCallback(
    async (message = "") => {
      setBlockedUntil("");
      if (step && step !== "SIGNED_OUT") {
        await post("/api/sign-out").catch(() => {});
      }
      await refresh();
      setNotice(message);
    },
    [step, refresh],
  );

  if (failure && !session) {
    return (
      <main className="ad-colonne">
        <p className="ad-erreur" role="alert">
          {failure}
        </p>
        <button type="button" className="ad-action" onClick={refresh}>
          Réessayer
        </button>
      </main>
    );
  }
  if (!session) {
    return null;
  }
  if (expired) {
    return <ExpiredLink onRestart={() => setExpired(false)} />;
  }
  if (session.step === "ACCESS_LINK") {
    return (
      <AccessLink
        onDone={async () => {
          await refresh();
          setNotice("Vos accès sont prêts. Connectez-vous pour les essayer.");
        }}
        onRestart={() => void restart()}
      />
    );
  }
  if (session.step === "SIGNED_IN") {
    return (
      <Frame
        session={session}
        failure={failure}
        path={path}
        visit={visit}
        navigate={go}
        refresh={refresh}
        onSignOut={() => restart()}
        onPasswordChanged={async () => {
          await refresh();
          setNotice("Mot de passe changé. Connectez-vous avec le nouveau.");
        }}
        onBlocked={async (until) => {
          setBlockedUntil(until);
          await refresh();
        }}
      />
    );
  }
  return (
    <SignIn
      session={session}
      notice={notice}
      blockedUntil={blockedUntil}
      onBlocked={async (until) => {
        setBlockedUntil(until);
        await refresh();
      }}
      onProgress={async () => {
        setNotice("");
        await refresh();
      }}
      onRestart={() => void restart()}
    />
  );
}
