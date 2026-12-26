import { type ReactNode, type Ref, type RefObject, useEffect, useId, useRef, useState } from "react";
import { MONTHS, REQUIRED_BACKUP_CODE, REQUIRED_CODE, capitalized } from "./texts";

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

interface TextAreaProps {
  label: string;
  name: string;
  defaultValue: string;
  lang?: string;
  /** Un point bleu : ce texte manque pour aller sur le site. */
  missing?: boolean;
}

/** Un texte de plusieurs lignes, dont la hauteur suit ce qui est écrit. */
export function TextArea({ label, name, defaultValue, lang, missing }: TextAreaProps) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(area);
  return (
    <div className={`ad-champ ${missing ? "ad-champ--manque" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <textarea className="ad-saisie" id={id} name={name} lang={lang} rows={1} defaultValue={defaultValue} ref={area} />
    </div>
  );
}

interface TextFieldProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  lang?: string | undefined;
  placeholder?: string;
  long?: boolean;
  maxLength?: number;
  error?: string | undefined;
  /** Un point bleu : ce texte manque pour aller sur le site. */
  missing?: boolean;
  /** Le français, tant que la traduction manque. */
  reference?: string | undefined;
}

/** Un champ d'une boîte, dont le texte est gardé par l'écran. */
export function TextField({ label, name, value, onChange, type = "text", lang, placeholder, long, maxLength, error, missing, reference }: TextFieldProps) {
  const id = useId();
  const field = {
    className: "ad-saisie",
    id,
    name,
    lang,
    placeholder,
    maxLength,
    value,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
  };
  return (
    <div className={`ad-champ ${error || missing ? "ad-champ--manque" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {long ? <LongText {...field} onText={onChange} /> : <input {...field} type={type} onChange={(event) => onChange(event.target.value)} />}
      {reference && (
        <p className="ad-reference" lang="fr">
          {reference}
        </p>
      )}
      <FieldError id={id} error={error} />
    </div>
  );
}

function LongText({ onText, ...field }: React.ComponentProps<"textarea"> & { onText: (value: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(area);
  return <textarea {...field} rows={1} ref={area} onChange={(event) => onText(event.target.value)} />;
}

function FieldError({ id, error }: { id: string; error: string | undefined }) {
  return error ? (
    <p className="ad-erreur" id={`${id}-error`} role="alert">
      {error}
    </p>
  ) : null;
}

interface SelectFieldProps {
  label: string;
  choices: { value: string; name: string }[];
  value: string;
  /** Sur un téléphone, il prend toute la largeur. */
  wide?: boolean;
  onChange: (value: string) => void;
}

export function SelectField({ label, choices, value, wide, onChange }: SelectFieldProps) {
  const id = useId();
  return (
    <div className={`ad-champ ${wide ? "ad-champ--large" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <select className="ad-saisie" id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.name}
          </option>
        ))}
      </select>
    </div>
  );
}

interface MonthProps {
  id: string;
  /** « 2026-10 », ou rien. */
  value: string;
  className: string;
  field?: string;
  name?: string;
  /** L'erreur affichée sous le mois. */
  describedBy?: string | undefined;
  /** Le premier choix de la liste, quand le mois peut manquer. */
  empty?: string;
  onChange: (value: string) => void;
}

/** Un mois et une année, en français dans tous les navigateurs. */
export function MonthInput({ id, value, className, field, name, describedBy, empty, onChange }: MonthProps) {
  const [month, setMonth] = useState(value.split("-")[1] ?? "");
  const [year, setYear] = useState(value.split("-")[0] ?? "");
  const change = (newMonth: string, newYear: string) => {
    const shownYear = newMonth && !newYear && newMonth !== month ? String(new Date().getFullYear()) : newYear;
    setMonth(newMonth);
    setYear(shownYear);
    onChange(newMonth && /^\d{4}$/.test(shownYear) ? `${shownYear}-${newMonth}` : "");
  };
  return (
    <span className="ad-mois">
      <select
        className={className}
        id={id}
        name={name}
        data-field={field}
        aria-invalid={describedBy ? true : undefined}
        aria-describedby={describedBy || undefined}
        value={month}
        onChange={(event) => change(event.target.value, year)}
      >
        {(empty || !month) && <option value="">{empty ?? "Mois"}</option>}
        {MONTHS.map((name, i) => (
          <option key={name} value={String(i + 1).padStart(2, "0")}>
            {capitalized(name)}
          </option>
        ))}
      </select>
      <input
        className={className}
        inputMode="numeric"
        maxLength={4}
        aria-label="Année"
        placeholder="Année"
        value={year}
        onChange={(event) => change(month, event.target.value.replace(/\D/g, ""))}
      />
    </span>
  );
}

interface MonthFieldProps {
  label: string;
  name: string;
  value: string;
  /** Le premier choix, quand le mois peut manquer. */
  empty?: string;
  error?: string | undefined;
  onChange: (value: string) => void;
}

export function MonthField({ label, name, value, empty, error, onChange }: MonthFieldProps) {
  const id = useId();
  return (
    <div className={`ad-champ ${error ? "ad-champ--manque" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <MonthInput id={id} name={name} className="ad-saisie" value={value} {...(empty ? { empty } : {})} describedBy={error && `${id}-error`} onChange={onChange} />
      <FieldError id={id} error={error} />
    </div>
  );
}

/** Firefox et Safari ne connaissent pas tous « field-sizing » : la hauteur est alors calculée ici. */
export function useAutoHeight(area: RefObject<HTMLTextAreaElement | null>): void {
  useEffect(() => {
    const element = area.current;
    if (!element || CSS.supports("field-sizing", "content")) {
      return;
    }
    const fit = () => {
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
    };
    fit();
    element.addEventListener("input", fit);
    // La largeur change avec la fenêtre, et le texte prend alors plus ou moins de lignes.
    const observer = new ResizeObserver(([entry]) => entry!.contentRect.width !== width && ((width = entry!.contentRect.width), fit()));
    let width = element.clientWidth;
    observer.observe(element);
    return () => {
      element.removeEventListener("input", fit);
      observer.disconnect();
    };
  });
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
