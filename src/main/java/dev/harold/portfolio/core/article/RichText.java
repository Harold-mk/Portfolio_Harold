package dev.harold.portfolio.core.article;

import dev.harold.portfolio.core.Links;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.owasp.html.HtmlPolicyBuilder;
import org.owasp.html.HtmlSanitizer;
import org.owasp.html.HtmlStreamEventReceiver;
import org.owasp.html.PolicyFactory;

/**
 * SEC-07 : ce qu'une phrase d'article peut contenir. Tout passe par OWASP Java HTML Sanitizer, à l'enregistrement puis à la préparation
 * de la page. Ce qu'il laisse devient une suite de morceaux connus : aucune balise reçue n'est recopiée telle quelle, sauf une formule,
 * dont chaque élément est dans la liste.
 */
public final class RichText {

    /** Au-delà, le coup de marqueur ne tient plus sur une ligne de téléphone. */
    public static final int LONGEST_MARK = 45;
    /** Une définition est une phrase courte. */
    public static final int LONGEST_NOTE = 90;
    private static final int LONGEST_LATEX = 2_000;

    private static final Pattern SITE_PAGE = Pattern.compile("/(?:fr|en)(?:/[a-z0-9-]+)*(?:#[a-z0-9-]+)?");
    private static final String LENGTH = "[-+]?[0-9.]{1,6}(?:em|ex|px)";

    /** Le langage des formules que les navigateurs dessinent, sans lien, sans script et sans style. */
    private static final PolicyFactory FORMULA = new HtmlPolicyBuilder()
            .allowElements("math", "mrow", "mi", "mo", "mn", "mtext", "mspace", "mfrac", "msqrt", "mroot", "msub", "msup", "msubsup", "munder", "mover",
                    "munderover", "mtable", "mtr", "mtd", "mstyle", "mpadded")
            .allowWithoutAttributes("math", "mrow", "mi", "mo", "mn", "mtext", "mspace", "mstyle")
            .allowAttributes("display").matching(false, "block").onElements("math")
            .allowAttributes("data-latex").matching((element, name, value) -> value.length() > LONGEST_LATEX ? null : value).onElements("math")
            .allowAttributes("stretchy", "fence", "separator", "accent", "accentunder", "displaystyle").matching(false, "true", "false").globally()
            .allowAttributes("scriptlevel").matching(Pattern.compile("[0-3]")).globally()
            .allowAttributes("mathvariant").matching(false, "normal").onElements("mi")
            .allowAttributes("width", "height", "depth", "rowspacing", "columnspacing", "lspace", "rspace", "voffset", "minsize", "maxsize", "linethickness")
            .matching(Pattern.compile(LENGTH + "(?: " + LENGTH + "){0,9}")).globally()
            .allowAttributes("columnalign").matching(Pattern.compile("(?:left|center|right)(?: (?:left|center|right)){0,9}")).onElements("mtable")
            .toFactory();

    private static final PolicyFactory SENTENCE = new HtmlPolicyBuilder()
            .allowElements("strong", "em", "mark", "a", "dfn")
            .allowUrlProtocols("https")
            .allowAttributes("href").matching((element, name, value) -> isAddress(value) ? value : null).onElements("a")
            .allowAttributes("data-word", "data-note").matching((element, name, value) -> value.isBlank() || value.length() > LONGEST_NOTE ? null : value)
            .onElements("dfn")
            .toFactory()
            .and(FORMULA);

    private RichText() {
    }

    /** « https:// », ou une page de ce site. Une autre forme d'adresse peut cacher un script ou mener ailleurs. */
    public static boolean isAddress(String address) {
        return Links.isSafe(address) || SITE_PAGE.matcher(address).matches();
    }

    /** Les morceaux d'une phrase, nettoyés. */
    public static List<Inline> read(String html) {
        if (html == null || html.isBlank()) {
            return List.of();
        }
        var reader = new Reader();
        HtmlSanitizer.sanitize(html, SENTENCE.apply(reader));
        return reader.pieces();
    }

    /** La même phrase, avec les seules mises en forme permises. Nettoyer deux fois ne change plus rien. */
    public static String clean(String html) {
        return write(read(html));
    }

    /** La même, sans mot expliqué : une note ne se place qu'à côté d'un paragraphe. */
    static String cleanWithoutDefinitions(String html) {
        return write(withoutDefinitions(read(html)));
    }

    /** Une formule seule, ou rien si ce n'en est pas une. */
    public static String cleanFormula(String mathml) {
        List<Inline> pieces = read(mathml);
        return pieces.size() == 1 && pieces.getFirst() instanceof Inline.Formula formula ? formula.mathml() : "";
    }

    /** Les mots seuls, sans les formules. */
    public static String plain(List<Inline> pieces) {
        return pieces.stream().map(piece -> switch (piece) {
            case Inline.Text text -> text.text();
            case Inline.Format format -> plain(format.inside());
            case Inline.Link link -> plain(link.inside());
            case Inline.Definition definition -> plain(definition.inside());
            case Inline.Formula ignored -> " ";
        }).collect(Collectors.joining());
    }

    /** Les mêmes morceaux, sans mot expliqué. */
    public static List<Inline> withoutDefinitions(List<Inline> pieces) {
        return pieces.stream().flatMap(piece -> switch (piece) {
            case Inline.Definition definition -> withoutDefinitions(definition.inside()).stream();
            case Inline.Format format -> List.<Inline>of(new Inline.Format(format.style(), withoutDefinitions(format.inside()))).stream();
            case Inline.Link link -> List.<Inline>of(new Inline.Link(link.address(), withoutDefinitions(link.inside()))).stream();
            default -> List.of(piece).stream();
        }).toList();
    }

    private static String write(List<Inline> pieces) {
        return pieces.stream().map(piece -> switch (piece) {
            case Inline.Text text -> escape(text.text());
            case Inline.Format format -> {
                String name = name(format.style());
                yield "<" + name + ">" + write(format.inside()) + "</" + name + ">";
            }
            case Inline.Link link -> "<a href=\"" + escape(link.address()) + "\">" + write(link.inside()) + "</a>";
            case Inline.Definition definition -> "<dfn data-word=\"" + escape(definition.word()) + "\" data-note=\"" + escape(definition.note()) + "\">"
                    + write(definition.inside()) + "</dfn>";
            case Inline.Formula formula -> "<math data-latex=\"" + escape(formula.latex()) + "\"" + formula.mathml().substring("<math".length());
        }).collect(Collectors.joining());
    }

    private static String name(Inline.Style style) {
        return switch (style) {
            case STRONG -> "strong";
            case EMPHASIS -> "em";
            case MARK -> "mark";
        };
    }

    static String escape(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    /** Reçoit ce que le nettoyeur a gardé, et en fait des morceaux de phrase. */
    private static final class Reader implements HtmlStreamEventReceiver {

        /** Une balise ouverte. Une balise en trop garde ses mots, mais ne met rien en forme. */
        private record Open(String name, List<String> attributes, List<Inline> inside, boolean ignored) {

            String attribute(String wanted) {
                for (int i = 0; i + 1 < attributes.size(); i += 2) {
                    if (attributes.get(i).equals(wanted)) {
                        return attributes.get(i + 1);
                    }
                }
                return "";
            }
        }

        private final Deque<Open> open = new ArrayDeque<>();
        private final List<Inline> whole = new ArrayList<>();
        private StringBuilder formula;
        private String latex = "";
        private int depth;

        List<Inline> pieces() {
            return List.copyOf(whole);
        }

        @Override
        public void openDocument() {
            // Rien à préparer.
        }

        @Override
        public void closeDocument() {
            while (!open.isEmpty()) {
                closeTag(open.peek().name());
            }
        }

        @Override
        public void openTag(String name, List<String> attributes) {
            var copy = List.copyOf(attributes);
            if (formula != null) {
                depth++;
                writeTag(name, copy);
            } else if (name.equals("math")) {
                formula = new StringBuilder();
                latex = new Open(name, copy, List.of(), false).attribute("data-latex");
                writeTag(name, copy);
            } else {
                boolean known = List.of("strong", "em", "mark", "a", "dfn").contains(name);
                boolean twice = open.stream().anyMatch(outer -> !outer.ignored() && outer.name().equals(name));
                open.push(new Open(name, copy, new ArrayList<>(), !known || twice));
            }
        }

        @Override
        public void closeTag(String name) {
            if (formula != null) {
                formula.append("</").append(name).append('>');
                if (depth-- == 0) {
                    add(new Inline.Formula(latex, formula.toString()));
                    formula = null;
                    depth = 0;
                }
                return;
            }
            if (open.isEmpty()) {
                return;
            }
            Open closed = open.pop();
            List<Inline> inside = List.copyOf(closed.inside());
            if (closed.ignored() || inside.isEmpty()) {
                inside.forEach(this::add);
                return;
            }
            switch (closed.name()) {
                case "strong" -> add(new Inline.Format(Inline.Style.STRONG, inside));
                case "em" -> add(new Inline.Format(Inline.Style.EMPHASIS, inside));
                case "mark" -> addIf(plain(inside).length() <= LONGEST_MARK, new Inline.Format(Inline.Style.MARK, inside), inside);
                case "a" -> addIf(!closed.attribute("href").isEmpty(), new Inline.Link(closed.attribute("href"), inside), inside);
                default -> addIf(!closed.attribute("data-word").isEmpty() && !closed.attribute("data-note").isEmpty(),
                        new Inline.Definition(closed.attribute("data-word"), closed.attribute("data-note"), inside), inside);
            }
        }

        @Override
        public void text(String text) {
            if (formula != null) {
                formula.append(escape(text));
            } else if (!text.isEmpty()) {
                add(new Inline.Text(text.replaceAll("[\\r\\n\\t]+", " ")));
            }
        }

        private void addIf(boolean allowed, Inline piece, List<Inline> inside) {
            if (allowed) {
                add(piece);
            } else {
                inside.forEach(this::add);
            }
        }

        /** Deux textes qui se suivent n'en font qu'un. */
        private void add(Inline piece) {
            List<Inline> here = open.isEmpty() ? whole : open.peek().inside();
            if (piece instanceof Inline.Text next && !here.isEmpty() && here.getLast() instanceof Inline.Text last) {
                here.set(here.size() - 1, new Inline.Text(last.text() + next.text()));
            } else {
                here.add(piece);
            }
        }

        private void writeTag(String name, List<String> attributes) {
            formula.append('<').append(name);
            for (int i = 0; i + 1 < attributes.size(); i += 2) {
                if (!attributes.get(i).equals("data-latex")) {
                    formula.append(' ').append(attributes.get(i)).append("=\"").append(escape(attributes.get(i + 1))).append('"');
                }
            }
            formula.append('>');
        }
    }
}
