package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.page.PageDates;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/** Le plan du site que lit Google (Q-05) : les pages en ligne, et la date de leur dernier changement. */
@Component
class SiteMap {

    static final String PATH = "/sitemap.xml";

    private static final Pattern MAIN = Pattern.compile("<main[ >].*</main>", Pattern.DOTALL);
    /** Une image compte par son nom et sa description. Une note dans la marge, comme « nouveau », ne compte pas. */
    private static final Pattern IMAGE = Pattern.compile("<img[^>]*?src=\"/images/([^\"]+)\"[^>]*>");
    private static final Pattern DECORATION = Pattern.compile("<em class=\"note.*?</em>|<!--.*?-->", Pattern.DOTALL);
    private static final Pattern TAG = Pattern.compile("<[^>]+>");
    private static final Pattern SPACES = Pattern.compile("\\s+");

    private final SiteProperties properties;
    private final PageDates dates;

    SiteMap(SiteProperties properties, PageDates dates) {
        this.properties = properties;
        this.dates = dates;
    }

    /** @param pages les pages à citer : leur adresse, puis leur code HTML */
    String write(Map<String, String> pages) {
        var contents = new HashMap<String, String>();
        pages.forEach((path, html) -> contents.put(path, content(html)));
        var text = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
        // Une adresse ne contient que des lettres simples, des chiffres et des tirets (R-05) : rien n'est à protéger dans le XML.
        new TreeMap<>(dates.follow(contents)).forEach((path, changedAt) ->
                text.append("  <url><loc>").append(properties.address()).append(path).append("</loc><lastmod>").append(changedAt).append("</lastmod></url>\n"));
        return text.append("</urlset>\n").toString();
    }

    /** Ce qu'un visiteur lit et voit. Le menu, le bas de page et les adresses des fichiers changent sans que la page change. */
    static String content(String html) {
        Matcher main = MAIN.matcher(html);
        String text = DECORATION.matcher(main.find() ? main.group() : html).replaceAll(" ");
        text = TAG.matcher(IMAGE.matcher(text).replaceAll(" $1 ")).replaceAll(" ");
        return SPACES.matcher(text).replaceAll(" ").strip();
    }

    /** Pour les robots des moteurs de recherche. L'administration n'y est pas citée : ce fichier est public. */
    String robots() {
        return "User-agent: *\nAllow: /\n\nSitemap: " + properties.address() + PATH + "\n";
    }
}
