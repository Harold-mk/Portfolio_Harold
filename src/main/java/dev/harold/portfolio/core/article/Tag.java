package dev.harold.portfolio.core.article;

import java.util.UUID;

/** Une étiquette du blog, en français comme les articles (B-03, B-09). */
public record Tag(UUID id, String name, TagDrawing drawing) {

    public Tag {
        name = name == null ? "" : name.strip();
        drawing = drawing == null ? TagDrawing.LEARNING : drawing;
    }
}
