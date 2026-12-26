import { useCallback, useEffect, useRef, useState } from "react";
import { type Problem, get, post } from "./api";
import { type Backup, BackupBox, backupState } from "./BackupBox";
import { CategoriesBox } from "./CategoriesBox";
import { CONTACTS, type Contact, ContactBox } from "./ContactBox";
import { type Cv, CvBox } from "./CvBox";
import { Dialog } from "./Dialog";
import { DomainsBox } from "./DomainsBox";
import { BackupCodeField, CodeField, CopyButton, PasswordField, codeProblem, valueOf } from "./fields";
import { type Subject, SubjectsBox } from "./SubjectsBox";
import { TagsBox } from "./TagsBox";
import { BackupCodeList, type Phone, PhoneKey } from "./phone";
import { Buttons, CancelButton, Line, SiteLink, Title } from "./parts";
import type { Tag } from "./articles";
import type { Domain } from "./career";
import type { Category } from "./projects";
import { REQUIRED_PASSWORD, day, explain } from "./texts";
import { useSubmit } from "./useSubmit";

type Action = "PASSWORD" | "PHONE" | "BACKUP_CODES";

interface Status {
  passwordChangedAt: string;
  phoneLinkedAt: string;
  backupCodesLeft: number;
  backupCodesTotal: number;
}

type Box =
  | { kind: "cv" }
  | { kind: "contact"; field: keyof Contact }
  | { kind: "categories" }
  | { kind: "tags" }
  | { kind: "domains" }
  | { kind: "subjects" }
  | { kind: "visits" }
  | { kind: "backup" }
  | { kind: "confirm"; action: Action }
  | { kind: "password" }
  | { kind: "phone"; phone: Phone }
  | { kind: "remaining" }
  | { kind: "codes"; codes: string[] };

const PURPOSE: Record<Action, string> = {
  PASSWORD: "changer le mot de passe", // Un texte, pas un secret. betterleaks:allow
  PHONE: "relier un autre téléphone",
  BACKUP_CODES: "créer dix codes de secours",
};

interface SettingsProps {
  /** Une boîte ne s'ouvre jamais sur une autre. Celle-ci laisse la place à l'avertissement, puis revient avec son contenu. */
  paused: boolean;
  onToast: (message: string) => void;
  /** Le mot de passe a changé : la session est fermée. */
  onPasswordChanged: () => Promise<void>;
  onBlocked: (until: string) => void;
}

/** Réglages : une ligne, une boîte. */
export function Settings({ paused, onToast, onPasswordChanged, onBlocked }: SettingsProps) {
  const [status, setStatus] = useState<Status | null>(null);
  const [cv, setCv] = useState<Cv | null>(null);
  const [contact, setContact] = useState<Contact>({ email: "", linkedin: "", github: "" });
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [error, setError] = useState("");
  const [openBox, setBox] = useState<Box | null>(null);
  const box = paused ? null : openBox;
  const refresh = useCallback(async () => {
    try {
      const [security, document, allCategories, allTags, allDomains, allSubjects, links, lastBackup] = await Promise.all([
        get<Status>("/api/security"),
        get<Cv | undefined>("/api/cv"),
        get<Category[]>("/api/categories"),
        get<Tag[]>("/api/tags"),
        get<Domain[]>("/api/domains"),
        get<Subject[]>("/api/message-subjects"),
        get<Contact>("/api/contact"),
        get<Backup>("/api/backup"),
      ]);
      setBackup(lastBackup);
      setCategories(allCategories);
      setTags(allTags);
      setDomains(allDomains);
      setSubjects(allSubjects);
      setContact(links);
      setCv(document ?? null);
      setStatus(security);
      setError("");
    } catch {
      setError(explain({ problem: "NETWORK" }));
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);

  const close = () => setBox(null);
  const saved = () => {
    close();
    onToast("Le site est à jour.");
  };
  const confirmed = async (action: Action) => {
    if (action === "PASSWORD") {
      setBox({ kind: "password" });
    } else if (action === "PHONE") {
      setBox({ kind: "phone", phone: await post<Phone>("/api/security/phone") });
    } else {
      setBox({ kind: "codes", codes: (await post<{ codes: string[] }>("/api/security/backup-codes")).codes });
      await refresh();
    }
  };
  const linked = async () => {
    close();
    onToast("Nouveau téléphone relié.");
    await refresh();
  };

  return (
    <>
      <Title name="Réglages" />
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      <section className="ad-groupe">
        <h2>Site</h2>
        {status && (
          <ul className="ad-liste">
            <Line name="CV" value={cv?.name ?? <span className="ad-etat ad-etat--brouillon">À ajouter</span>} onOpen={() => setBox({ kind: "cv" })} />
            {(Object.keys(CONTACTS) as (keyof Contact)[]).map((field) => (
              <Line
                key={field}
                name={CONTACTS[field]}
                value={contact[field].replace(/^https:\/\/(www\.)?/, "") || <span className="ad-etat ad-etat--brouillon">À écrire</span>}
                onOpen={() => setBox({ kind: "contact", field })}
              />
            ))}
          </ul>
        )}
      </section>
      <section className="ad-groupe">
        <h2>Listes</h2>
        {status && (
          <ul className="ad-liste">
            <Line name="Catégories des projets" value={categories.length} onOpen={() => setBox({ kind: "categories" })} />
            <Line name="Étiquettes du blog" value={tags.length} onOpen={() => setBox({ kind: "tags" })} />
            <Line name="Domaines de compétences" value={domains.length} onOpen={() => setBox({ kind: "domains" })} />
            <Line name="Objets du formulaire" value={subjects.length} onOpen={() => setBox({ kind: "subjects" })} />
          </ul>
        )}
      </section>
      <section className="ad-groupe">
        <h2>Sécurité</h2>
        {status && (
          <ul className="ad-liste">
            <Line
              name="Mot de passe"
              value={`Changé le ${day(status.passwordChangedAt)}`}
              onOpen={() => setBox({ kind: "confirm", action: "PASSWORD" })}
            />
            <Line
              name="Authenticator"
              value={`Relié le ${day(status.phoneLinkedAt)}`}
              onOpen={() => setBox({ kind: "confirm", action: "PHONE" })}
            />
            <Line
              name="Codes de secours"
              value={`${status.backupCodesLeft} sur ${status.backupCodesTotal}`}
              onOpen={() => setBox({ kind: "remaining" })}
            />
          </ul>
        )}
      </section>
      <section className="ad-groupe">
        <h2>Suivi</h2>
        {status && (
          <ul className="ad-liste">
            <Line name="Visites" value="Ouvrir Umami" onOpen={() => setBox({ kind: "visits" })} />
            {backup && <Line name="Sauvegarde" value={backupState(backup)} onOpen={() => setBox({ kind: "backup" })} />}
          </ul>
        )}
      </section>
      {box?.kind === "visits" && (
        <Dialog title="Visites" onClose={close}>
          <p>Umami s’ouvre dans un nouvel onglet, en lecture seule. Il se ferme avec votre session.</p>
          <p>Sur chaque appareil, ouvrez le site une fois avec « Voir le site ». Vos visites n’y seront plus comptées.</p>
          <div className="ad-actions">
            <a className="ad-bouton" href="/visites" target="_blank" rel="noopener">
              Ouvrir Umami
            </a>
            <SiteLink className="ad-action" />
            <CancelButton onClose={close} />
          </div>
        </Dialog>
      )}
      {box?.kind === "backup" && backup && <BackupBox backup={backup} onClose={close} />}
      {box?.kind === "cv" && (
        <CvBox
          cv={cv}
          onChanged={(changed) => {
            setCv(changed);
            onToast("Le CV est à jour.");
          }}
          onClose={close}
        />
      )}
      {box?.kind === "categories" && (
        <CategoriesBox
          categories={categories}
          onSaved={(changed) => {
            setCategories(changed);
            saved();
          }}
          onClose={close}
        />
      )}
      {box?.kind === "tags" && (
        <TagsBox
          tags={tags}
          onSaved={(changed) => {
            setTags(changed);
            saved();
          }}
          onClose={close}
        />
      )}
      {box?.kind === "domains" && (
        <DomainsBox
          domains={domains}
          onSaved={(changed) => {
            setDomains(changed);
            saved();
          }}
          onClose={close}
        />
      )}
      {box?.kind === "subjects" && (
        <SubjectsBox
          subjects={subjects}
          onSaved={(changed) => {
            setSubjects(changed);
            saved();
          }}
          onClose={close}
        />
      )}
      {box?.kind === "contact" && (
        <ContactBox
          field={box.field}
          value={contact[box.field]}
          onSaved={(changed) => {
            setContact(changed);
            saved();
          }}
          onClose={close}
        />
      )}
      {box?.kind === "confirm" && <ConfirmBox action={box.action} onConfirmed={confirmed} onBlocked={onBlocked} onClose={close} />}
      {box?.kind === "password" && <PasswordBox onChanged={onPasswordChanged} onClose={close} />}
      {box?.kind === "phone" && <PhoneBox phone={box.phone} onLinked={linked} onClose={close} />}
      {box?.kind === "remaining" && status && (
        <Dialog title="Codes de secours" onClose={close}>
          <p>
            Il en reste {status.backupCodesLeft} sur {status.backupCodesTotal}. En créer de nouveaux annule les anciens.
          </p>
          <div className="ad-actions">
            <button type="button" className="ad-bouton" onClick={() => setBox({ kind: "confirm", action: "BACKUP_CODES" })}>
              Créer dix codes
            </button>
            <CancelButton onClose={close} />
          </div>
        </Dialog>
      )}
      {box?.kind === "codes" && (
        <Dialog title="Dix codes de secours" onClose={close}>
          <p>À garder hors du téléphone. Ils ne s’afficheront plus.</p>
          <div data-copy-area>
            <BackupCodeList codes={box.codes} />
            <div className="ad-actions">
              <button type="button" className="ad-bouton" onClick={close}>
                Je les ai gardés
              </button>
              <CopyButton text={box.codes.join("\n")} label="Copier" done="Copiés" />
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

interface ConfirmProps {
  action: Action;
  onConfirmed: (action: Action) => Promise<void>;
  onBlocked: (until: string) => void;
  onClose: () => void;
}

/** SEC-05 : le mot de passe et un code, avant une action sensible. */
function ConfirmBox({ action, onConfirmed, onBlocked, onClose }: ConfirmProps) {
  const [withBackupCode, setWithBackupCode] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [codeError, setCodeError] = useState("");
  const password = useRef<HTMLInputElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const failPassword = (message: string) => {
    setPasswordError(message);
    password.current?.focus();
  };
  const failCode = (message: string) => {
    setCodeError(message);
    code.current?.focus();
    code.current?.select();
  };
  const refuse = (problem: Problem) => {
    if (problem.until) {
      onBlocked(problem.until);
    } else if (problem.problem === "PASSWORD") {
      failPassword(explain(problem));
    } else {
      failCode(explain(problem));
    }
  };
  const { submit, busy } = useSubmit(async (form) => {
    const typed = valueOf(form, "password");
    const value = valueOf(form, "code");
    if (!typed) {
      failPassword(REQUIRED_PASSWORD);
      return;
    }
    const missing = codeProblem(value, withBackupCode);
    if (missing) {
      failCode(missing);
      return;
    }
    await post("/api/security/confirmation", { action, password: typed, ...(withBackupCode ? { backupCode: value } : { code: value }) });
    await onConfirmed(action);
  }, refuse);
  const field = { name: "code", inputRef: code, error: codeError, onChange: () => setCodeError("") };
  return (
    <Dialog title={"C’est bien vous\u00a0?"} onClose={onClose}>
      <p>Votre mot de passe et un code, avant de {PURPOSE[action]}.</p>
      <form noValidate onSubmit={submit}>
        <PasswordField
          label="Mot de passe"
          name="password"
          inputRef={password}
          error={passwordError}
          onChange={() => setPasswordError("")}
        />
        {withBackupCode ? (
          <BackupCodeField key="backup" label="Un des codes de secours" {...field} />
        ) : (
          <CodeField key="app" label="Dans l’application Authenticator" {...field} />
        )}
        <Buttons verb="Confirmer" busy={busy} onClose={onClose}>
          <button
            type="button"
            className="ad-action ad-a-droite"
            onClick={() => {
              setCodeError("");
              setWithBackupCode(!withBackupCode);
            }}
          >
            {withBackupCode ? "Utiliser l’application" : "Code de secours"}
          </button>
        </Buttons>
      </form>
    </Dialog>
  );
}

function PasswordBox({ onChanged, onClose }: { onChanged: () => Promise<void>; onClose: () => void }) {
  const [error, setError] = useState("");
  const password = useRef<HTMLInputElement>(null);
  const { submit, busy } = useSubmit(
    async (form) => {
      await post("/api/security/password", { password: valueOf(form, "password") });
      await onChanged();
    },
    (problem) => {
      setError(explain(problem));
      password.current?.focus();
    },
  );
  return (
    <Dialog title="Nouveau mot de passe" onClose={onClose}>
      <p>Toutes les sessions se fermeront. Vous vous reconnecterez avec le nouveau.</p>
      <form noValidate onSubmit={submit}>
        <PasswordField
          isNew
          label="Nouveau mot de passe"
          name="password"
          note="15 caractères au moins."
          inputRef={password}
          error={error}
          onChange={() => setError("")}
        />
        <Buttons verb="Changer" busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function PhoneBox({ phone, onLinked, onClose }: { phone: Phone; onLinked: () => Promise<void>; onClose: () => void }) {
  const [error, setError] = useState("");
  const code = useRef<HTMLInputElement>(null);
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
      await post("/api/security/phone/link", { code: value });
      await onLinked();
    },
    (problem) => fail(explain(problem)),
  );
  return (
    <Dialog title="Relier un autre téléphone" onClose={onClose}>
      <p>Scannez ce QR code avec Authenticator, puis écrivez le code affiché. L’ancien téléphone ne servira plus.</p>
      <form noValidate onSubmit={submit}>
        <PhoneKey phone={phone} />
        <CodeField label="Six chiffres" name="code" inputRef={code} error={error} onChange={() => setError("")} />
        <Buttons verb="Relier" busy={busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}
