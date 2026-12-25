package dev.harold.portfolio.core.project;

import dev.harold.portfolio.core.Text;
import java.util.UUID;

/** @param formula une courte formule écrite à la main, facultative */
public record Category(UUID id, Text name, String formula, Drawing drawing) {

    public Category {
        name = name == null ? Text.EMPTY : name;
        formula = formula == null ? "" : formula;
        drawing = drawing == null ? Drawing.PLAIN : drawing;
    }
}
