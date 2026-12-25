package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.project.Drawing;
import java.util.List;

/**
 * La fiche d'un projet, dans une langue (P-06, U-05). Un bloc vide ne s'affiche pas.
 *
 * @param categories les catégories, à la suite
 * @param date       « Octobre 2026 »
 * @param demo       l'adresse de la démo, ou rien
 * @param code       l'adresse du code, ou rien
 * @param next       le projet suivant, ou rien s'il est seul
 */
public record ProjectPage(Words title, String categories, String date, Words duration, Words role, Words part, String technologies, String demo, String code,
                          Shot image, List<Words.Paragraph> problem, List<Step> steps, List<Words.Paragraph> solution, List<Measure> measures,
                          List<Shot> views, Next next) {

    public record Step(Words title, Words text, String formula) {
    }

    public record Measure(Words value, Words label) {
    }

    /** @param drawing le dessin de sa catégorie, si le projet n'a pas d'image */
    public record Next(String title, String path, Shot image, Drawing drawing) {

        /** Tout sauf le dernier mot, qui reste collé à la flèche. */
        public String beginning() {
            return title.substring(0, title.lastIndexOf(' ') + 1);
        }

        public String lastWord() {
            return title.substring(title.lastIndexOf(' ') + 1);
        }
    }

    /** Le titre rapetisse quand il est long (D-4.5). */
    public String titleSize() {
        int length = title.text().length();
        return length <= 30 ? "" : length <= 55 ? "titre-projet--long" : "titre-projet--tres-long";
    }

    /** Le lien « Aller au contenu » et le fil ont besoin des trois temps du récit. */
    public boolean hasStory() {
        return !problem.isEmpty() || !steps.isEmpty() || !solution.isEmpty() || !measures.isEmpty();
    }
}
