package dev.harold.portfolio.core.profile;

import dev.harold.portfolio.core.Text;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** @param projects les projets où elle a servi, en ligne ou non */
public record Skill(UUID id, UUID domain, Text name, List<UUID> projects) {

    public Skill {
        name = name == null ? Text.EMPTY : new Text(name.fr().strip(), name.en().strip());
        projects = projects == null ? List.of() : projects.stream().distinct().sorted().toList();
    }

    /** R-21 : avec un projet en ligne, elle est « Dans mes projets ». Sinon, elle est dans « Mes connaissances ». */
    public boolean isUsedIn(Set<UUID> onlineProjects) {
        return projects.stream().anyMatch(onlineProjects::contains);
    }
}
