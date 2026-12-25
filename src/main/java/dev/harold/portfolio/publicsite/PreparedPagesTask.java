package dev.harold.portfolio.publicsite;

import java.util.concurrent.TimeUnit;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Voit ce que le site n'a pas fait lui-même, comme les textes chargés par une commande. Absent des tests Java. */
@Component
@ConditionalOnWebApplication
@EnableScheduling
@ConditionalOnProperty("site.follow-commands")
class PreparedPagesTask {

    private final PreparedPages pages;

    PreparedPagesTask(PreparedPages pages) {
        this.pages = pages;
    }

    @Scheduled(fixedDelay = 5, timeUnit = TimeUnit.SECONDS)
    void look() {
        pages.prepareIfChanged();
    }
}
