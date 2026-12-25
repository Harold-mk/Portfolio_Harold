import { type ReactNode, type Ref, useId, useRef, useState } from "react";
import { REQUIRED_BACKUP_CODE, REQUIRED_CODE } from "./texts";

interface FieldProps {
  label: string;
  name: string;
  error?: string | undefined;
  note?: string;
  inputRef?: Ref<HTMLInputElement>;
  /** Efface l'erreur dès que la saisie reprend. */
  onChange?: () => void;
}

interface FrameProps extends FieldProps {
  className?: string;
  children?: ReactNode;
  input: Omit<React.ComponentProps<"input">, "name" | "ref" | "onChange">;
}

function Field({ label, name, error, note, inputRef, onChange, className = "", children, input }: FrameProps) {
  const id = useId();
  const described = [note && `${id}-note`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={`ad-champ ${className} ${error ? "ad-champ--manque" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <input
        className="ad-saisie"
        {...input}
        id={id}
        name={name}
        ref={inputRef}
        onChange={onChange}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
      />
      {note && (
        <p className="ad-reference" id={`${id}-note`}>
          {note}
        </p>
      )}
      {children}
      {error && (
        <p className="ad-erreur" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function EmailField(props: FieldProps) {
  return <Field {...props} input={{ type: "email", autoComplete: "username" }} />;
}

/** « Afficher » remplace la double saisie. */
export function PasswordField({ isNew = false, ...props }: FieldProps & { isNew?: boolean }) {
  const [visible, setVisible] = useState(false);
  const verb = visible ? "Masquer" : "Afficher";
  return (
    <Field
      {...props}
      className="ad-champ--secret"
      input={{
        type: visible ? "text" : "password",
        autoComplete: isNew ? "new-password" : "current-password", // Un texte, pas un secret. betterleaks:allow
        autoCapitalize: "none",
        spellCheck: false,
      }}
    >
      <button type="button" className="ad-action" aria-label={`${verb} le mot de passe`} onClick={() => setVisible(!visible)}>
        {verb}
      </button>
    </Field>
  );
}

export function CodeField(props: FieldProps) {
  return (
    <Field
      {...props}
      input={{ className: "ad-saisie ad-saisie--code", type: "text", inputMode: "numeric", autoComplete: "one-time-code", maxLength: 6 }}
    />
  );
}

export function BackupCodeField(props: FieldProps) {
  return <Field {...props} input={{ type: "text", autoComplete: "off", autoCapitalize: "characters", spellCheck: false, maxLength: 9 }} />;
}

/** Ce qui manque à un code saisi, avant de l'envoyer : le serveur ne compte pas cet oubli comme un essai. */
export function codeProblem(value: string, isBackupCode: boolean): string {
  if (isBackupCode) {
    return value.replace(/[^a-z0-9]/gi, "").length === 8 ? "" : REQUIRED_BACKUP_CODE;
  }
  return /^\d{6}$/.test(value.trim()) ? "" : REQUIRED_CODE;
}

/** Lit un champ du formulaire. */
export function valueOf(form: HTMLFormElement, name: string): string {
  return String(new FormData(form).get(name) ?? "");
}

interface CopyProps {
  text: string;
  label: string;
  done: string;
}

export function CopyButton({ text, label, done }: CopyProps) {
  const [copied, setCopied] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Le navigateur refuse : le texte est sélectionné, il reste à le copier au clavier.
      const source = button.current?.closest("[data-copy-area]")?.querySelector("[data-copy]");
      if (source) {
        getSelection()?.selectAllChildren(source);
      }
    }
  };
  return (
    <button type="button" className="ad-action" ref={button} onClick={copy}>
      <span role="status">{copied ? done : label}</span>
    </button>
  );
}
