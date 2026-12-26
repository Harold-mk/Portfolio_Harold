package dev.harold.portfolio.publicsite;

import java.util.List;
import java.util.UUID;

/**
 * À propos dans une langue (P-03, P-08). Un bloc vide ne s'affiche pas.
 *
 * @param story     « Mon histoire », un paragraphe par ligne
 * @param education du présent vers le passé
 * @param values    ce à quoi Harold tient
 * @param domains   les compétences, rangées par domaine
 * @param proofs    les projets en ligne où une compétence a servi, du plus récent au plus ancien
 * @param goal      « Mon projet », le même texte que sur l'accueil
 * @param search    « Ma recherche », ou rien si Harold la masque
 */
public record AboutPage(Words title, Words phrase, boolean hasCv, List<Words.Paragraph> story, List<Career.Stage> education, List<Value> values,
                        List<SkillDomain> domains, List<ProjectCard> proofs, Words goal, List<SearchLine> search) {

    /** @param key « rigour », « excellence », « sharing » ou « curiosity » */
    public record Value(String key, Words text) {
    }

    /**
     * R-21 : ce qu'un projet en ligne prouve, puis le reste.
     *
     * @param known les compétences sans projet en ligne
     */
    public record SkillDomain(String name, List<ProvenSkill> proven, List<KnownSkill> known) {

        /** Un mot souligné mène à un article : le domaine l'explique alors. */
        public boolean hasArticle() {
            return known.stream().anyMatch(skill -> skill.article() != null);
        }
    }

    /** @param article l'adresse de l'article en ligne qui en parle, ou rien */
    public record KnownSkill(String name, String article) {
    }

    public record ProvenSkill(String name, List<ProjectCard> projects) {

        /** Les identifiants de ses projets, pour le fil. */
        public String proofs() {
            return String.join(" ", projects.stream().map(ProjectCard::id).map(UUID::toString).toList());
        }
    }

    /** @param key « internship », « apprenticeship » ou « sectors » */
    public record SearchLine(String key, Words value, Words detail) {
    }

    /** « Faisons connaissance. » laisse sa place à la note « moi, en 3D ». Un titre plus long s'écrit plus petit. */
    public boolean isLong() {
        return title.text().length() > 24;
    }

    public boolean hasProof() {
        return !proofs.isEmpty();
    }
}
