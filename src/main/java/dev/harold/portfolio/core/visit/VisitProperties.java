package dev.harold.portfolio.core.visit;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param umami            adresse d'Umami, joignable par le site et par Caddy seulement. Vide, aucune visite n'est comptée
 * @param databaseUrl      base d'Umami, où le site efface les visites trop anciennes (R-26). Vide, il n'efface rien
 * @param databaseUser     compte du site dans cette base. Il lit et efface les visites, rien d'autre
 * @param databasePassword absent sur l'ordinateur, où la base n'est joignable que dans le réseau de Docker
 */
@ConfigurationProperties("visits")
record VisitProperties(@DefaultValue("") String umami, @DefaultValue("") String databaseUrl, @DefaultValue("site") String databaseUser,
                       @DefaultValue("") String databasePassword) {
}
