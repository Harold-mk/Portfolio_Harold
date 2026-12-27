package dev.harold.portfolio.admin;

import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param address     adresse de l'administration, sans chemin. Elle n'est jamais celle du site public
 * @param siteAddress adresse du site public, pour le lien « Voir le site »
 * @param visitsAddress adresse d'Umami, à part : une faille d'Umami ne toucherait pas la session de Harold (SEC-19)
 */
@ConfigurationProperties("admin")
record AdminProperties(URI address, URI siteAddress, URI visitsAddress) {

    /** À quoi sert l'adresse demandée. Tout ce qui n'est ni l'administration ni Umami est le site public. */
    enum Place { SITE, ADMIN, VISITS }

    Place place(HttpServletRequest request) {
        String host = request.getServerName();
        if (address.getHost().equalsIgnoreCase(host)) {
            return Place.ADMIN;
        }
        return visitsAddress.getHost().equalsIgnoreCase(host) ? Place.VISITS : Place.SITE;
    }

    boolean isAdminHost(HttpServletRequest request) {
        return place(request) == Place.ADMIN;
    }

    boolean isVisitsHost(HttpServletRequest request) {
        return place(request) == Place.VISITS;
    }

    /** Sur Internet, les cookies ne voyagent que par une connexion chiffrée. */
    boolean secureCookies() {
        return "https".equals(address.getScheme());
    }

    /**
     * Le préfixe « __Host- » est une demande au navigateur : il refuse ce cookie s'il vient d'une autre adresse du domaine ou d'une
     * connexion en clair. Sur l'ordinateur, sans HTTPS, Safari refuserait tout cookie ainsi nommé.
     */
    static String cookieName(String name, boolean secure) {
        return secure ? "__Host-" + name : name;
    }

    /** Le jeton est placé après le #. Un navigateur n'envoie pas cette partie au serveur : aucun journal ne la garde. */
    String accessLink(String token) {
        return address + "/acces#" + token;
    }
}
