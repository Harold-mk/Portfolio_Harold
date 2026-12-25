package dev.harold.portfolio.core.access;

import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param keyFile   fichier de la clé qui chiffre celle de l'application de codes. Il reste hors du dépôt et hors de la base
 * @param createKey crée ce fichier s'il manque : utile sur un ordinateur de développement, dangereux sur le serveur,
 *                  où une clé perdue doit se voir
 */
@ConfigurationProperties("access")
record AccessProperties(Path keyFile, @DefaultValue("false") boolean createKey) {
}
