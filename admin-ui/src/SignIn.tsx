import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Problem, type Session, post } from "./api";
import { SignatureLine } from "./drawings";
import { BackupCodeField, CodeField, EmailField, PasswordField, codeProblem, valueOf } from "./fields";
import portrait from "./portrait.webp";
import { REQUIRED_CREDENTIALS, explain, time } from "./texts";
import { useSubmit } from "./useSubmit";

let isFirstScreen = true;

/** Les écrans d'entrée : l'avatar d'un côté, une étape de l'autre. */
export function Entrance({ title, children, onRestart }: { title: string; children: ReactNode; onRestart: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} – Administration`;
    // L'étape suivante se lit depuis son titre, en haut de l'écran. Au premier affichage, le navigateur s'en charge.
    if (!isFirstScreen) {
      scrollTo({ top: 0, behavior: "instant" });
      heading.current?.focus({ preventScroll: true });
    }
    isFirstScreen = false;
  }, [title]);
  return (
    <div className="ad-connexion">
      <header className="ad-connexion-image ad-noir">
        <a
          className="ad-signature"
          href="/connexion"
          aria-label="Harold, administration"
          onClick={(event) => {
            event.preventDefault();
            onRestart();
          }}
        >
          Harold
          <SignatureLine />
        </a>
        <em className="ad-manuscrit" aria-hidden="true">
          accès =<br />
          mot de passe
          <br />× code
        </em>
        <img src={portrait} width="700" height="1508" alt="" />
      </header>
      <main>
        <div>
          <h1 tabIndex={-1} ref={heading}>
            {title}
          </h1>
          {children}
        </div>
      </main>
    </div>
  );
}

interface SignInProps {
  session: Session;
  /** Pourquoi Harold se retrouve ici, par exemple après 30 minutes sans activité. */
  notice: string;
  /** Fin du blocage, ou vide. */
  blockedUntil: string;
  onBlocked: (until: string) => void;
  /** Relit la session après une étape réussie. */
  onProgress: () => Promise<void>;
  /** Abandonne une connexion commencée. */
  onRestart: () => void;
}

export function SignIn({ session, notice, blockedUntil, onBlocked, onProgress, onRestart }: SignInProps) {
  if (blockedUntil) {
    return <Blocked until={blockedUntil} onRestart={onRestart} />;
  }
  const steps = { onBlocked, onProgress, onRestart };
  return session.step === "CODE" ? <CodeStep {...steps} /> : <PasswordStep {...steps} notice={notice} />;
}

function Blocked({ until, onRestart }: { until: string; onRestart: () => void }) {
  return (
    <Entrance title="Accès fermé" onRestart={onRestart}>
      <p className="ad-discret" role="alert">
        Cinq essais faux ont été faits. L’accès rouvre à {time(new Date(until))}.
      </p>
      <button type="button" className="ad-action" onClick={onRestart}>
        Revenir à la connexion
      </button>
    </Entrance>
  );
}

interface StepProps {
  onBlocked: (until: string) => void;
  onProgress: () => Promise<void>;
  onRestart: () => void;
}

function PasswordStep({ notice, onBlocked, onProgress, onRestart }: StepProps & { notice: string }) {
  const [error, setError] = useState("");
  const password = useRef<HTMLInputElement>(null);
  const refuse = (problem: Problem) => {
    if (problem.until) {
      onBlocked(problem.until);
      return;
    }
    setError(explain(problem));
    password.current?.focus();
  };
  const { submit, busy } = useSubmit(async (form) => {
    const email = valueOf(form, "email");
    const typed = valueOf(form, "password");
    if (!email.trim() || !typed) {
      setError(REQUIRED_CREDENTIALS);
      password.current?.focus();
      return;
    }
    await post("/api/sign-in/password", { email, password: typed });
    await onProgress();
  }, refuse);
  return (
    <Entrance title="Connexion" onRestart={onRestart}>
      {notice && (
        <p className="ad-discret" role="status">
          {notice}
        </p>
      )}
      <form noValidate onSubmit={submit}>
        <EmailField label="E-mail" name="email" onChange={() => setError("")} />
        <PasswordField label="Mot de passe" name="password" inputRef={password} error={error} onChange={() => setError("")} />
        <button className="ad-bouton" aria-disabled={busy}>
          Continuer
        </button>
      </form>
    </Entrance>
  );
}

function CodeStep({ onBlocked, onProgress, onRestart }: StepProps) {
  const [withBackupCode, setWithBackupCode] = useState(false);
  const [error, setError] = useState("");
  const code = useRef<HTMLInputElement>(null);
  useEffect(() => code.current?.focus(), [withBackupCode]);
  const fail = (message: string) => {
    setError(message);
    code.current?.focus();
    code.current?.select();
  };
  const { submit, busy } = useSubmit(
    async (form) => {
      const value = valueOf(form, "code");
      const missing = codeProblem(value, withBackupCode);
      if (missing) {
        fail(missing);
        return;
      }
      await post("/api/sign-in/code", withBackupCode ? { backupCode: value } : { code: value });
      await onProgress();
    },
    (problem) => (problem.until ? onBlocked(problem.until) : fail(explain(problem))),
  );
  const field = { name: "code", inputRef: code, error, onChange: () => setError("") };
  return (
    <Entrance title={withBackupCode ? "Code de secours" : "Code à six chiffres"} onRestart={onRestart}>
      <form noValidate onSubmit={submit}>
        {withBackupCode ? (
          <BackupCodeField key="backup" label="Un des codes gardés hors du téléphone" {...field} />
        ) : (
          <CodeField key="app" label="Dans l’application Authenticator" {...field} />
        )}
        <button className="ad-bouton" aria-disabled={busy}>
          Entrer
        </button>
        <button
          type="button"
          className="ad-action"
          onClick={() => {
            setError("");
            setWithBackupCode(!withBackupCode);
          }}
        >
          {withBackupCode ? "Utiliser l’application" : "Utiliser un code de secours"}
        </button>
      </form>
    </Entrance>
  );
}
