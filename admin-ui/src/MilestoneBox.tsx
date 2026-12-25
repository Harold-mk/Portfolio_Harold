import { useEffect, useRef, useState } from "react";
import { type MissingText, type Problem, Refusal, post } from "./api";
import { ConfirmBox } from "./boxes";
import { Dialog } from "./Dialog";
import { Choices } from "./editing";
import { MonthField, TextField } from "./fields";
import { CancelButton, Filters } from "./parts";
import { KINDS, type Kind, type Milestone } from "./career";
import type { Language, Text } from "./projects";
import { MISSING, explain } from "./texts";
import { useSubmit } from "./useSubmit";

interface MilestoneBoxProps {
  milestone: Milestone;
  onChange: (milestone: Milestone) => void;
  onDone: (message: string) => void;
  onClose: () => void;
}

/** Une expérience ou une formation, écrite dans les deux langues (V-11). En brouillon, elle reste hors du site. */
export function MilestoneBox({ milestone, onChange, onDone, onClose }: MilestoneBoxProps) {
  const [language, setLanguage] = useState<Language>("fr");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [question, setQuestion] = useState<"withdraw" | "delete" | null>(null);
  /** Le champ à montrer, une fois sa langue à l'écran. */
  const [target, setTarget] = useState("");
  const form = useRef<HTMLFormElement>(null);
  // Le titre de la boîte reste celui de la ligne ouverte, même pendant la saisie.
  const [heading] = useState(milestone.title.fr);
  const { id, kind, online } = milestone;
  const isEducation = kind === "EDUCATION";
  const address = `/api/milestones/${id}`;
  useEffect(() => {
    if (target) {
      form.current?.querySelector<HTMLElement>(`[name="${target}"]`)?.focus();
      setTarget("");
    }
  }, [target]);

  const keyOf = (field: string, missingIn: MissingText["language"]) => (/title|description/.test(field) ? `${field}.${missingIn === "ENGLISH" ? "en" : "fr"}` : field);
  const refuse = ({ fields = [], ...problem }: Problem) => {
    const first = fields[0];
    if (first) {
      setErrors(Object.fromEntries(fields.map((missing) => [keyOf(missing.field, missing.language), MISSING[missing.language]])));
      setLanguage(first.language === "ENGLISH" ? "en" : "fr");
      setTarget(first.field);
    } else if (problem.problem === "END_BEFORE_START") {
      setErrors({ end: "La fin est avant le début." });
      setTarget("end");
    } else {
      setErrors({ "": explain(problem) });
    }
  };
  const save = async (publish: boolean) => {
    await post(id ? address : "/api/milestones", { ...milestone, online: publish });
    onDone(publish ? "Le site est à jour." : "Gardé en brouillon.");
  };
  const { submit, busy } = useSubmit(() => save(true), refuse);
  const change = (field: string, part: Partial<Milestone>) => {
    setErrors(({ [field]: _, ...others }) => others);
    onChange({ ...milestone, ...part });
  };
  const written = (field: "title" | "description", label: string, long = false) => {
    const text: Text = milestone[field];
    const missing = language === "en" && Boolean(text.fr.trim()) && !text.en.trim();
    return (
      <TextField
        key={field + language}
        label={label}
        name={field}
        long={long}
        lang={language === "en" ? "en" : undefined}
        value={text[language]}
        error={errors[`${field}.${language}`]}
        missing={missing}
        reference={missing ? text.fr : undefined}
        onChange={(value) => change(`${field}.${language}`, { [field]: { ...text, [language]: value } })}
      />
    );
  };

  if (question) {
    const it = isEducation ? "cette formation" : "cette expérience";
    const withdraw = question === "withdraw";
    return (
      <ConfirmBox
        key={question}
        title={withdraw ? `Retirer ${it} du site\u00a0?` : `Supprimer ${it}\u00a0?`}
        verb={withdraw ? "Retirer" : "Supprimer"}
        focusOnCancel={!withdraw}
        action={async () => {
          await post(`${address}/${question}`);
          onDone(withdraw ? "Elle n’est plus sur le site." : "Supprimée.");
        }}
        onClose={() => setQuestion(null)}
      >
        <p>{withdraw ? "Elle redevient un brouillon. Rien n’est perdu." : "Cette suppression est définitive."}</p>
      </ConfirmBox>
    );
  }
  return (
    <Dialog key="milestone" title={heading || (isEducation ? "Nouvelle formation" : "Nouvelle expérience")} large onClose={onClose}>
      <form noValidate onSubmit={submit} ref={form}>
        <Filters label="Langue de saisie" choices={{ fr: "Français", en: "English" }} value={language} onChange={setLanguage} />
        {!isEducation && (
          <div className="ad-champ">
            <span className="ad-nom">Type</span>
            <Choices
              label="Type"
              single
              choices={(["INTERNSHIP", "HACKATHON"] as const).map((value) => ({ value, name: KINDS[value] }))}
              chosen={[kind]}
              onChange={([value]) => change("", { kind: value as Kind })}
            />
          </div>
        )}
        {written("title", isEducation ? "Diplôme ou année" : "Intitulé")}
        {written("description", isEducation ? "Spécialité" : "Mission et résultat", true)}
        <div className="ad-duo">
          <TextField
            label={isEducation ? "Établissement" : kind === "HACKATHON" ? "Organisateur" : "Entreprise"}
            name="organisation"
            value={milestone.organisation}
            error={errors.organisation}
            onChange={(organisation) => change("organisation", { organisation })}
          />
          <TextField label="Ville" name="city" placeholder="Facultatif" value={milestone.city} onChange={(city) => change("city", { city })} />
          <MonthField
            label={kind === "HACKATHON" ? "Mois" : "Début"}
            name="start"
            value={milestone.start}
            error={errors.start}
            onChange={(start) => change("start", { start })}
          />
          {kind !== "HACKATHON" && (
            <MonthField label="Fin" name="end" empty="En cours" value={milestone.end} error={errors.end} onChange={(end) => change("end", { end })} />
          )}
        </div>
        {errors[""] && (
          <p className="ad-erreur" role="alert">
            {errors[""]}
          </p>
        )}
        <div className="ad-actions">
          <button className="ad-bouton" aria-disabled={busy}>
            {online ? "Enregistrer" : "Publier"}
          </button>
          {online ? (
            <CancelButton onClose={onClose} />
          ) : (
            <button type="button" className="ad-action" onClick={() => void save(false).catch((error: unknown) => refuse(error instanceof Refusal ? error.details : { problem: "SERVER" }))}>
              Garder en brouillon
            </button>
          )}
          {id && online && (
            <button type="button" className="ad-action ad-a-droite" onClick={() => setQuestion("withdraw")}>
              Retirer du site
            </button>
          )}
          {id && (
            <button type="button" className={`ad-action ${online ? "" : "ad-a-droite"}`} onClick={() => setQuestion("delete")}>
              Supprimer
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
