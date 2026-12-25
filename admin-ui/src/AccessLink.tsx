import { useEffect, useRef, useState } from "react";
import { type Problem, post } from "./api";
import { Entrance } from "./SignIn";
import { CodeField, CopyButton, EmailField, PasswordField, codeProblem, valueOf } from "./fields";
import { BackupCodeList, type Phone, PhoneKey } from "./phone";
import { explain } from "./texts";
import { useSubmit } from "./useSubmit";

interface AccessLinkProps {
  /** Les trois écrans sont finis : il reste à se connecter. */
  onDone: () => Promise<void>;
  onRestart: () => void;
}

/** SEC-06 : les trois écrans du lien affiché par la commande du serveur. */
export function AccessLink({ onDone, onRestart }: AccessLinkProps) {
  const [phone, setPhone] = useState<Phone | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  if (codes) {
    return <CodesStep codes={codes} onDone={onDone} onRestart={onRestart} />;
  }
  return phone ? (
    <PhoneStep phone={phone} onDone={setCodes} onRestart={onRestart} />
  ) : (
    <PasswordStep onDone={setPhone} onRestart={onRestart} />
  );
}

export function ExpiredLink({ onRestart }: { onRestart: () => void }) {
  return (
    <Entrance title="Lien expiré" onRestart={onRestart}>
      <p className="ad-discret">
        Il sert une seule fois, pendant 15 minutes. Pour en obtenir un autre, relancez la commande sur le serveur.
      </p>
      <button type="button" className="ad-action" onClick={onRestart}>
        Revenir à la connexion
      </button>
    </Entrance>
  );
}

function PasswordStep({ onDone, onRestart }: { onDone: (phone: Phone) => void; onRestart: () => void }) {
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const refuse = (problem: Problem) => {
    if (problem.problem === "EMAIL_INCOMPLETE") {
      setEmailError(explain(problem));
      email.current?.focus();
    } else {
      setPasswordError(explain(problem));
      password.current?.focus();
    }
  };
  const { submit, busy } = useSubmit(
    async (form) =>
      onDone(await post<Phone>("/api/setup/password", { email: valueOf(form, "email"), password: valueOf(form, "password") })),
    refuse,
  );
  return (
    <Entrance title="Mot de passe" onRestart={onRestart}>
      <p className="ad-discret">Étape 1 sur 3. Votre gestionnaire de mots de passe peut le créer pour vous.</p>
      <form noValidate onSubmit={submit}>
        <EmailField
          label="E-mail"
          name="email"
          note="Il sert à vous connecter et reçoit les alertes."
          inputRef={email}
          error={emailError}
          onChange={() => setEmailError("")}
        />
        <PasswordField
          isNew
          label="Nouveau mot de passe"
          name="password"
          note="15 caractères au moins."
          inputRef={password}
          error={passwordError}
          onChange={() => setPasswordError("")}
        />
        <button className="ad-bouton" aria-disabled={busy}>
          Continuer
        </button>
      </form>
    </Entrance>
  );
}

function PhoneStep({ phone, onDone, onRestart }: { phone: Phone; onDone: (codes: string[]) => void; onRestart: () => void }) {
  const [error, setError] = useState("");
  const code = useRef<HTMLInputElement>(null);
  useEffect(() => code.current?.focus({ preventScroll: true }), []);
  const fail = (message: string) => {
    setError(message);
    code.current?.focus();
    code.current?.select();
  };
  const { submit, busy } = useSubmit(
    async (form) => {
      const value = valueOf(form, "code");
      const missing = codeProblem(value, false);
      if (missing) {
        fail(missing);
        return;
      }
      onDone((await post<{ codes: string[] }>("/api/setup/phone", { code: value })).codes);
    },
    (problem) => fail(explain(problem)),
  );
  return (
    <Entrance title="Authenticator" onRestart={onRestart}>
      <p className="ad-discret">Étape 2 sur 3. Scannez ce QR code avec l’application, puis écrivez le code qu’elle affiche.</p>
      <form noValidate onSubmit={submit}>
        <PhoneKey phone={phone} />
        <CodeField label="Six chiffres" name="code" inputRef={code} error={error} onChange={() => setError("")} />
        <button className="ad-bouton" aria-disabled={busy}>
          Continuer
        </button>
      </form>
    </Entrance>
  );
}

function CodesStep({ codes, onDone, onRestart }: { codes: string[]; onDone: () => Promise<void>; onRestart: () => void }) {
  const [error, setError] = useState("");
  const { submit, busy } = useSubmit(
    async () => {
      await post("/api/setup/finish");
      await onDone();
    },
    (problem) => setError(explain(problem)),
  );
  return (
    <Entrance title="Codes de secours" onRestart={onRestart}>
      <p className="ad-discret">Étape 3 sur 3. À garder hors du téléphone. Ils ne s’afficheront plus.</p>
      <form noValidate onSubmit={submit} data-copy-area>
        <BackupCodeList codes={codes} />
        {error && (
          <p className="ad-erreur" role="alert">
            {error}
          </p>
        )}
        <button className="ad-bouton" aria-disabled={busy}>
          Je les ai gardés
        </button>
        <CopyButton text={codes.join("\n")} label="Copier" done="Copiés" />
      </form>
    </Entrance>
  );
}
