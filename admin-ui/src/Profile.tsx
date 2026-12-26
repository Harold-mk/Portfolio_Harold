import { useCallback, useEffect, useState } from "react";
import { get } from "./api";
import { PlusIcon } from "./icons";
import { MilestoneBox } from "./MilestoneBox";
import { Filters, Title } from "./parts";
import { type Domain, KINDS, type Milestone, newMilestone, period } from "./career";
import type { ArticleRow } from "./ArticleList";
import type { Row } from "./ProjectList";
import { type EditedSkill, SkillBox } from "./SkillBox";
import { explain } from "./texts";

type Tab = "SKILLS" | "EXPERIENCES" | "EDUCATIONS";
const TABS: Record<Tab, string> = { SKILLS: "Compétences", EXPERIENCES: "Expériences", EDUCATIONS: "Formations" };

interface ProfileProps {
  /** Une boîte ne s'ouvre jamais sur une autre : celle-ci laisse la place à l'avertissement, puis revient avec son texte. */
  paused: boolean;
  onToast: (message: string) => void;
}

/** Profil (A-03) : les compétences par domaine, puis les expériences et les formations. */
export function Profile({ paused, onToast }: ProfileProps) {
  const [tab, setTab] = useState<Tab>("SKILLS");
  const [domains, setDomains] = useState<Domain[] | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [projects, setProjects] = useState<Row[]>([]);
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [skill, setSkill] = useState<EditedSkill | null>(null);
  const [milestone, setMilestone] = useState<Milestone | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const [allDomains, allMilestones, allProjects, allArticles] = await Promise.all([
        get<Domain[]>("/api/domains"),
        get<Milestone[]>("/api/milestones"),
        get<Row[]>("/api/projects"),
        get<ArticleRow[]>("/api/articles"),
      ]);
      setMilestones(allMilestones);
      setProjects(allProjects);
      setArticles(allArticles);
      setDomains(allDomains);
      setError("");
    } catch {
      setError(explain({ problem: "NETWORK" }));
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);

  const done = (message: string) => {
    setSkill(null);
    setMilestone(null);
    onToast(message);
    void refresh();
  };
  const add = () => {
    if (tab === "SKILLS") {
      const { id, skills } = domains![0]!;
      setSkill({ id: null, name: { fr: "", en: "" }, domain: id, place: skills.length, projects: [], article: null });
    } else {
      setMilestone(newMilestone(tab === "EDUCATIONS" ? "EDUCATION" : "INTERNSHIP"));
    }
  };
  const rows = milestones.filter(({ kind }) => (kind === "EDUCATION") === (tab === "EDUCATIONS"));
  return (
    <>
      <Title name="Profil">
        {domains && (tab !== "SKILLS" || domains.length > 0) && (
          <button type="button" className="ad-bouton" onClick={add}>
            <PlusIcon />
            Ajouter
          </button>
        )}
      </Title>
      {error && (
        <p className="ad-erreur" role="alert">
          {error}
        </p>
      )}
      {domains && <Filters label="Choisir une partie du profil" choices={TABS} value={tab} onChange={setTab} />}
      {domains && tab === "SKILLS" && domains.length === 0 && (
        <p className="ad-vide">Aucune compétence pour l’instant. Créez d’abord un domaine dans Réglages.</p>
      )}
      {domains && tab === "SKILLS" && domains.length > 0 && (
        <>
          <div className="ad-groupes">
            {domains.map(({ id, name, skills }) => (
              <section key={id} className="ad-groupe">
                <h2>{name.fr}</h2>
                {skills.length > 0 ? (
                  <ul className="ad-mots">
                    {skills.map(({ id: skillId, name: skillName, projects: used, article, used: online }, place) => (
                      <li key={skillId}>
                        <button
                          type="button"
                          className={online ? "ad-mot--relie" : undefined}
                          onClick={() => setSkill({ id: skillId, name: skillName, domain: id, place, projects: used, article })}
                        >
                          {skillName.fr}
                          {online && <span className="lu">, reliée à un projet</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="ad-discret">Vide, donc absent du site.</p>
                )}
              </section>
            ))}
          </div>
          <p className="ad-discret ad-pied-liste ad-legende-mots">Reliée à un projet</p>
        </>
      )}
      {domains && tab !== "SKILLS" && rows.length === 0 && (
        <p className="ad-vide">{tab === "EDUCATIONS" ? "Aucune formation pour l’instant." : "Aucune expérience pour l’instant."}</p>
      )}
      {domains && tab !== "SKILLS" && rows.length > 0 && (
        <ul className="ad-liste">
          {rows.map((row) => (
            <li key={row.id}>
              <button type="button" className="ad-ligne ad-ligne--date" onClick={() => setMilestone(row)}>
                <small className="ad-ligne-quand">{period(row)}</small>
                <span className="ad-ligne-nom">
                  <b>{row.title.fr}</b>
                  <small>{[row.kind === "EDUCATION" ? "" : KINDS[row.kind], row.organisation, row.city].filter(Boolean).join(", ")}</small>
                </span>
                <small className="ad-ligne-etat">{!row.online && <span className="ad-etat ad-etat--brouillon">Brouillon</span>}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {skill && !paused && (
        <SkillBox skill={skill} domains={domains!} projects={projects} articles={articles} onChange={setSkill} onDone={done} onClose={() => setSkill(null)} />
      )}
      {milestone && !paused && (
        <MilestoneBox milestone={milestone} onChange={setMilestone} onDone={done} onClose={() => setMilestone(null)} />
      )}
    </>
  );
}
