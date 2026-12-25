package dev.harold.portfolio.core;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class CoreConfiguration {

    /** L'heure passe toujours par ici : les tests avancent une fausse horloge au lieu d'attendre 15 minutes. */
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}
