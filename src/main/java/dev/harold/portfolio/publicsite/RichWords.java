package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.article.Inline;
import dev.harold.portfolio.publicsite.ArticlePage.Note;
import dev.harold.portfolio.publicsite.ArticlePage.Piece;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/** Les phrases d'un article, avec leurs signes d'imprimerie. */
final class RichWords {

    private static final Pattern SIGN_AFTER = Pattern.compile("^(?:\\u00a0?[.,;:!?…»)\\]])+");
    private static final Pattern SIGN_BEFORE = Pattern.compile("(?:[(\\[“]|«\\u00a0?)$");

    private RichWords() {
    }

    static List<Piece> of(List<Inline> phrase) {
        var pieces = new ArrayList<Piece>();
        for (Inline part : phrase) {
            pieces.add(switch (part) {
                case Inline.Text(String text) -> text(Typography.french(text));
                case Inline.Format(Inline.Style style, List<Inline> inside) -> holding(switch (style) {
                    case STRONG -> "strong";
                    case EMPHASIS -> "em";
                    case MARK -> "mark";
                }, inside, "");
                case Inline.Link(String address, List<Inline> inside) -> holding("link", inside, address);
                case Inline.Definition(String ignored, String note, List<Inline> inside) -> holding("word", inside, "");
                case Inline.Formula(String latex, String mathml) -> new Piece("formula", mathml, List.of(), "", "", "");
            });
        }
        return glued(pieces);
    }

    static List<Note> notes(List<Inline> phrase) {
        return phrase.stream().flatMap(part -> switch (part) {
            case Inline.Definition(String word, String note, List<Inline> ignored) -> Stream.of(new Note(Typography.french(word), Typography.french(note)));
            case Inline.Format(Inline.Style ignored, List<Inline> inside) -> notes(inside).stream();
            case Inline.Link(String ignored, List<Inline> inside) -> notes(inside).stream();
            default -> Stream.<Note>empty();
        }).toList();
    }

    /** Entre guillemets, sans jamais les doubler. */
    static List<Piece> quoted(List<Piece> pieces) {
        String words = plain(pieces).strip();
        if (words.startsWith("«")) {
            return pieces;
        }
        boolean straight = words.length() > 1 && (words.startsWith("\"") && words.endsWith("\"") || words.startsWith("“") && words.endsWith("”"));
        var quoted = new ArrayList<>(pieces);
        if (straight && quoted.getFirst().kind().equals("text") && quoted.getLast().kind().equals("text")) {
            quoted.set(0, text(quoted.getFirst().text().stripLeading().substring(1)));
            String last = quoted.getLast().text().stripTrailing();
            quoted.set(quoted.size() - 1, text(last.substring(0, last.length() - 1)));
        }
        quoted.addFirst(text("«\u00a0"));
        quoted.addLast(text("\u00a0»"));
        return glued(quoted);
    }

    static int length(List<Piece> pieces) {
        return plain(pieces).length();
    }

    private static String plain(List<Piece> pieces) {
        return String.join("", pieces.stream().map(piece -> piece.kind().equals("text") ? piece.text() : plain(piece.inside())).toList());
    }

    private static Piece text(String text) {
        return new Piece("text", text, List.of(), "", "", "");
    }

    private static Piece holding(String kind, List<Inline> inside, String address) {
        return new Piece(kind, "", of(inside), address, "", "");
    }

    /** Une formule et un coup de marqueur forment un seul bloc pour le navigateur : la ponctuation voisine les suit. */
    private static List<Piece> glued(List<Piece> pieces) {
        for (int i = 0; i < pieces.size(); i++) {
            Piece piece = pieces.get(i);
            if (!piece.kind().equals("formula") && !piece.kind().equals("mark")) {
                continue;
            }
            String before = piece.before();
            String after = piece.after();
            if (i > 0 && pieces.get(i - 1).kind().equals("text")) {
                String text = pieces.get(i - 1).text();
                Matcher sign = SIGN_BEFORE.matcher(text);
                if (sign.find()) {
                    before = sign.group();
                    pieces.set(i - 1, text(text.substring(0, sign.start())));
                }
            }
            if (i + 1 < pieces.size() && pieces.get(i + 1).kind().equals("text")) {
                String text = pieces.get(i + 1).text();
                Matcher sign = SIGN_AFTER.matcher(text);
                if (sign.find()) {
                    after = sign.group();
                    pieces.set(i + 1, text(text.substring(sign.end())));
                }
            }
            pieces.set(i, new Piece(piece.kind(), piece.text(), piece.inside(), piece.address(), before, after));
        }
        return pieces;
    }
}
