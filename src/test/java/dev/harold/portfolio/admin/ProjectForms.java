package dev.harold.portfolio.admin;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Des projets inventés, comme l'éditeur les envoie. */
final class ProjectForms {

    private ProjectForms() {
    }

    static Map<String, Object> text(String french, String english) {
        var text = new LinkedHashMap<String, Object>();
        text.put("fr", french);
        text.put("en", english);
        return text;
    }

    /** Ce qu'il faut pour aller en ligne, et rien de plus. */
    static Map<String, Object> minimal(String french, String english, String month, String... categories) {
        var project = new LinkedHashMap<String, Object>();
        project.put("title", text(french, english));
        project.put("phrase", text("Une phrase sur « " + french + " ».", "A sentence about “" + english + "”."));
        project.put("categories", List.of(categories));
        project.put("month", month);
        project.put("problem", text("Un problème.", "A problem."));
        project.put("solution", text("Une solution.", "A solution."));
        return project;
    }

    /** Tous les champs remplis. */
    static Map<String, Object> complete(String mainImage, String viewImage, String... categories) {
        Map<String, Object> project = minimal("Prévision des ventes", "Sales forecast", "2026-10", categories);
        project.put("duration", text("6 semaines", "6 weeks"));
        project.put("role", text("En équipe de 3", "In a team of 3"));
        project.put("part", text("Le modèle", "The model"));
        project.put("technologies", "Python, PostgreSQL");
        project.put("demo", "https://example.com/demo");
        project.put("code", "https://github.com/example/ventes");
        project.put("image", mainImage);
        project.put("problem", text("Des ventes [[mal prévues]].\n\nUn autre paragraphe ?", "Sales [[badly forecast]].\n\nAnother paragraph."));
        project.put("steps", new ArrayList<>(List.of(
                step(text("Nettoyer", "Clean"), text("Les données sont relues.", "The data is reviewed."), ""),
                step(text("Mesurer", "Measure"), text("Une erreur moyenne.", "A mean error."), "y = f(x) + ε"))));
        project.put("measures", new ArrayList<>(List.of(Map.of("value", text("12 %", "12%"), "label", text("d'erreur en moins", "less error")))));
        project.put("views", new ArrayList<>(List.of(Map.of("image", viewImage, "caption", text("La courbe.", "The curve."), "description",
                text("Une courbe qui monte.", "A rising curve.")))));
        return project;
    }

    private static Map<String, Object> step(Map<String, Object> title, Map<String, Object> text, String formula) {
        return new LinkedHashMap<>(Map.of("title", title, "text", text, "formula", formula));
    }
}
