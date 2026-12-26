import { useRef, useState } from "react";
import { type Problem, post } from "./api";
import { ConfirmBox } from "./boxes";
import { Dialog } from "./Dialog";
import { Choices } from "./editing";
import { SelectField, TextField } from "./fields";
import { Buttons } from "./parts";
import type { ArticleRow } from "./ArticleList";
import { UNTITLED } from "./articles";
import type { Domain } from "./career";
import type { Text } from "./projects";
import type { Row } from "./ProjectList";
import { MISSING, explain } from "./texts";
import { useSubmit } from "./useSubmit";

/** Une compétence ouverte dans sa boîte. Une nouvelle n'a pas encore d'identifiant. */
export interface EditedSkill {
  id: string | null;
  name: Text;
  domain: string;
  /** Sa place dans son domaine, à partir de zéro. */
  place: number;
  projects: string[];
  article: string | null;
}

interface SkillBoxProps {
  skill: EditedSkill;
  domains: Domain[];
  projects: Row[];
  articles: ArticleRow[];
  onChange: (skill: EditedSkill) => void;
  onDone: (message: string) => void;
  onClose: () => void;
}

export function SkillBox({ skill, domains, projects, articles, onChange, onDone, onClose }: SkillBoxProps) {
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const saved = domains.flatMap(({ skills }) => skills).find(({ id }) => id === skill.id);
  const change = (part: Partial<EditedSkill>) => {
    setError(null);
    onChange({ ...skill, ...part });
  };
  /** Combien de places dans ce domaine, avec cette compétence. */
  const placesIn = (domain: string) => {
    const { skills } = domains.find(({ id }) => id === domain)!;
    return skills.length + (skills.some(({ id }) => id === skill.id) ? 0 : 1);
  };
  const refuse = ({ fields, ...problem }: Problem) => {
    const missing = fields?.[0];
    setError(missing ? { field: missing.language, message: MISSING[missing.language] } : { field: "", message: explain(problem) });
    if (missing) {
      form.current?.querySelector<HTMLElement>(`[name=${missing.language}]`)?.focus();
    }
  };
  const { submit, busy } = useSubmit(async () => {
    const { id, ...body } = skill;
    await post(id ? `/api/skills/${id}` : "/api/skills", body);
    onDone("Le site est à jour.");
  }, refuse);
  const errorOf = (field: string) => (error?.field === field ? error.message : undefined);
  // Un projet en brouillon n'est proposé que s'il est déjà relié : son lien ne se perd pas.
  const offered = projects.filter(({ id, status }) => status !== "DRAFT" || skill.projects.includes(id));
  const readable = articles.filter(({ id, status }) => status !== "DRAFT" || skill.article === id);

  if (deleting) {
    return (
      <ConfirmBox
        key="delete"
        title={"Supprimer cette compétence\u00a0?"}
        verb="Supprimer"
        focusOnCancel
        action={async () => {
          await post(`/api/skills/${skill.id}/delete`);
          onDone("Compétence supprimée.");
        }}
        onClose={() => setDeleting(false)}
      >
        <p>Cette suppression est définitive.</p>
      </ConfirmBox>
    );
  }
  return (
    <Dialog key="skill" title={saved ? saved.name.fr : "Nouvelle compétence"} large onClose={onClose}>
      <form noValidate onSubmit={submit} ref={form}>
        <div className="ad-duo">
          <TextField label="Français" name="FRENCH" value={skill.name.fr} error={errorOf("FRENCH")} onChange={(fr) => change({ name: { ...skill.name, fr } })} />
          <TextField label="English" name="ENGLISH" lang="en" value={skill.name.en} error={errorOf("ENGLISH")} onChange={(en) => change({ name: { ...skill.name, en } })} />
          <SelectField
            wide
            label="Domaine"
            choices={domains.map(({ id, name }) => ({ value: id, name: name.fr }))}
            value={skill.domain}
            onChange={(domain) => change({ domain, place: placesIn(domain) - 1 })}
          />
          <SelectField
            label="Place"
            choices={Array.from({ length: placesIn(skill.domain) }, (_, i) => ({ value: String(i), name: `${i + 1} sur ${placesIn(skill.domain)}` }))}
            value={String(skill.place)}
            onChange={(place) => change({ place: Number(place) })}
          />
        </div>
        {offered.length > 0 && (
          <div className="ad-champ">
            <span className="ad-nom">Projets</span>
            <Choices
              label="Projets"
              choices={offered.map(({ id, title, status }) => ({ value: id, name: (title || "Projet sans titre") + (status === "DRAFT" ? ", brouillon" : "") }))}
              chosen={skill.projects}
              onChange={(chosen) => change({ projects: chosen })}
            />
          </div>
        )}
        {readable.length > 0 && (
          <SelectField
            label="Article"
            choices={[
              { value: "", name: "Aucun" },
              ...readable.map(({ id, title, status }) => ({ value: id, name: (title || UNTITLED) + (status === "DRAFT" ? ", brouillon" : "") })),
            ]}
            value={skill.article ?? ""}
            onChange={(article) => change({ article: article || null })}
          />
        )}
        {errorOf("") && (
          <p className="ad-erreur" role="alert">
            {error!.message}
          </p>
        )}
        <Buttons verb="Enregistrer" busy={busy} onClose={onClose}>
          {skill.id && (
            <button type="button" className="ad-action ad-a-droite" onClick={() => setDeleting(true)}>
              Supprimer
            </button>
          )}
        </Buttons>
      </form>
    </Dialog>
  );
}
