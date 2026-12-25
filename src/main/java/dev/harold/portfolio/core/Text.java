package dev.harold.portfolio.core;

/** Un texte dans les deux langues (R-06). Une langue qui manque est un texte vide, jamais une absence. */
public record Text(String fr, String en) {

    public static final Text EMPTY = new Text("", "");

    public Text {
        fr = fr == null ? "" : fr;
        en = en == null ? "" : en;
    }

    public String in(Language language) {
        return language == Language.FRENCH ? fr : en;
    }

    public boolean isEmpty() {
        return fr.isBlank() && en.isBlank();
    }
}
