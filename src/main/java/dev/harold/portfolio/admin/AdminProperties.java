package dev.harold.portfolio.admin;

import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param address     adresse de l'administration, sans chemin. Elle n'est jamais celle du site public
 * @param siteAddress adresse du site public, pour le lien « Voir le site »
 */
@ConfigurationProperties("admin")
record AdminProperties(URI address, URI siteAddress) {

    boolean isAdminHost(HttpServletRequest request) {
        return address.getHost().equalsIgnoreCase(request.getServerName());
    }

    /** Sur Internet, les cookies ne voyagent que par une connexion chiffrée. */
    boolean secureCookies() {
        return "https".equals(address.getScheme());
    }

    /** Le jeton est placé après le #. Un navigateur n'envoie pas cette partie au serveur : aucun journal ne la garde. */
    String accessLink(String token) {
        return address + "/acces#" + token;
    }
}
