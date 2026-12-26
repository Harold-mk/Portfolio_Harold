package dev.harold.portfolio.core.visit;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;

/** Compte une visite (L-04, R-24). Umami ne reçoit que la page, une adresse coupée qui donne le pays, le site d'origine et le téléchargement du CV. */
@Service
@EnableConfigurationProperties(VisitProperties.class)
public class Visits {

    /** Le numéro du site dans Umami, écrit aussi dans umami/setup.sql. */
    static final String WEBSITE = "6d2f0f3c-7c7e-4a53-9f0e-2f1f5d2b8a10";
    /** Le nom de l'événement qu'Umami affiche pour un téléchargement du CV. */
    private static final String CV = "cv";
    private static final Pattern DOMAIN = Pattern.compile("[a-z0-9-]{1,63}(\\.[a-z0-9-]{1,63}){1,8}");
    private static final Pattern NOT_PLAIN = Pattern.compile("[^\\x20-\\x7e]");
    private static final int LONGEST_BROWSER = 400;
    /** Ce qui reste d'une adresse : assez pour un pays, trop peu pour une personne. */
    private static final int IPV4_KEPT = 3;
    private static final int IPV6_KEPT = 6;

    private final VisitLimits limits;
    private final Umami umami;

    Visits(VisitLimits limits, Umami umami) {
        this.limits = limits;
        this.umami = umami;
    }

    /**
     * Rend la main aussitôt. Une visite perdue ne se voit pas : le site passe avant la mesure.
     *
     * @param page       une page en ligne, vérifiée par le site public
     * @param from       le site d'origine, ou un texte vide
     * @param cv         le visiteur a téléchargé le CV depuis cette page
     * @param connection l'adresse de connexion. Elle n'est ni gardée ni transmise en entier
     * @param browser    ce que le navigateur dit de lui. Umami s'en sert pour reconnaître un robot et une même visite, sans le garder
     */
    public void count(String page, String from, boolean cv, String connection, String browser) {
        if (browser == null || browser.isBlank() || !umami.isPresent() || !limits.allow(connection)) {
            return;
        }
        var visit = new LinkedHashMap<String, Object>();
        visit.put("website", WEBSITE);
        visit.put("hostname", "site");
        visit.put("url", page);
        if (from != null && DOMAIN.matcher(from).matches()) {
            visit.put("referrer", "https://" + from + "/");
        }
        if (cv) {
            visit.put("name", CV);
        }
        visit.put("ip", cut(connection));
        // Vides : Umami les tirerait sinon du nom du navigateur. Sa base les efface aussi.
        visit.put("browser", "");
        visit.put("os", "");
        visit.put("device", "");
        String plain = NOT_PLAIN.matcher(browser).replaceAll("");
        umami.send(Map.of("type", "event", "payload", visit), plain.substring(0, Math.min(plain.length(), LONGEST_BROWSER)));
    }

    /** « 203.0.113.42 » devient « 203.0.113.0 ». */
    static String cut(String connection) {
        InetAddress address = InetAddress.ofLiteral(connection);
        byte[] bytes = address.getAddress();
        Arrays.fill(bytes, address instanceof Inet6Address ? IPV6_KEPT : IPV4_KEPT, bytes.length, (byte) 0);
        try {
            return InetAddress.getByAddress(bytes).getHostAddress();
        } catch (UnknownHostException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
