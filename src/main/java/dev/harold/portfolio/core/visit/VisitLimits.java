package dev.harold.portfolio.core.visit;

import dev.harold.portfolio.core.access.KeyedDigests;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import org.springframework.stereotype.Component;

/** SEC-11 : 300 pages par heure au plus pour une connexion. Son empreinte ne reste qu'en mémoire, une heure. */
@Component
class VisitLimits {

    static final int PAGES = 300;
    static final Duration KEPT = Duration.ofHours(1);
    /** Un afflux d'adresses inventées ne remplit pas la mémoire du site. */
    private static final int CONNECTIONS = 20_000;
    /** En IPv6, un même accès à Internet dispose de toutes les adresses qui commencent par ces huit octets. */
    private static final int IPV6_NETWORK = 8;

    private record Hour(Instant start, int pages) {
    }

    private final KeyedDigests digests;
    private final Clock clock;
    private final Map<String, Hour> hours = new HashMap<>();

    VisitLimits(KeyedDigests digests, Clock clock) {
        this.digests = digests;
        this.clock = clock;
    }

    synchronized boolean allow(String connection) {
        Instant now = clock.instant();
        String digest = digest(connection);
        Hour hour = hours.get(digest);
        if (hour == null || !hour.start().plus(KEPT).isAfter(now)) {
            forgetOld();
            if (hours.size() >= CONNECTIONS) {
                return false;
            }
            hour = new Hour(now, 0);
        }
        if (hour.pages() >= PAGES) {
            return false;
        }
        hours.put(digest, new Hour(hour.start(), hour.pages() + 1));
        return true;
    }

    /** Appelé aussi chaque minute : une empreinte ne reste pas parce que plus personne ne vient. */
    synchronized void forgetOld() {
        Instant now = clock.instant();
        hours.values().removeIf(hour -> !hour.start().plus(KEPT).isAfter(now));
    }

    synchronized int size() {
        return hours.size();
    }

    private String digest(String connection) {
        InetAddress address = InetAddress.ofLiteral(connection);
        byte[] network = address instanceof Inet6Address ? Arrays.copyOf(address.getAddress(), IPV6_NETWORK) : address.getAddress();
        return HexFormat.of().formatHex(digests.of("visit-connection", network));
    }
}
