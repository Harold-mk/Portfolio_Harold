package dev.harold.invalid.core;

import dev.harold.invalid.publicsite.Screen;

public class Rule {

    private final Screen forbidden = new Screen();

    public Screen forbidden() {
        return forbidden;
    }
}
