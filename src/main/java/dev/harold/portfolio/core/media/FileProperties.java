package dev.harold.portfolio.core.media;

import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** @param folder dossier des images et du CV, à l'écart du site (SEC-17) */
@ConfigurationProperties("files")
record FileProperties(Path folder) {
}
