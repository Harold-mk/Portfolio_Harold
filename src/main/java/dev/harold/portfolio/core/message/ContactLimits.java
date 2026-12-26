package dev.harold.portfolio.core.message;

import dev.harold.portfolio.core.Dates;
import dev.harold.portfolio.core.access.KeyedDigests;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.Arrays;
import java.util.Locale;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * SEC-11, SEC-12 : cinq messages par heure pour une connexion, un accusé par jour pour une adresse, vingt en tout.
 * La base ne garde que des empreintes, effacées dès qu'elles ne servent plus.
 */
@Repository
class ContactLimits {

    static final int MESSAGES_PER_CONNECTION = 5;
    static final Duration CONNECTION_KEPT = Duration.ofHours(1);
    static final int ACKNOWLEDGEMENTS = 20;
    static final Duration ADDRESS_KEPT = Duration.ofHours(24);
    /** En IPv6, un même accès à Internet dispose de toutes les adresses qui commencent par ces huit octets. */
    private static final int IPV6_NETWORK = 8;

    private final JdbcClient database;
    private final KeyedDigests digests;
    private final Clock clock;

    ContactLimits(JdbcClient database, KeyedDigests digests, Clock clock) {
        this.database = database;
        this.digests = digests;
        this.clock = clock;
    }

    /** À appeler en premier, dans la transaction : les envois passent l'un après l'autre, donc vingt envois au même instant ne trompent pas un compte. */
    void takeTurn() {
        database.sql("lock table contact_sending in share row exclusive mode").update();
    }

    /** @return faux si cette connexion a déjà envoyé cinq messages depuis une heure */
    boolean countSending(String connection) {
        byte[] digest = digests.of("contact-connection", network(connection));
        int recent = database.sql("select count(*) from contact_sending where connection = :connection and sent_at > :since")
                .param("connection", digest)
                .param("since", Dates.toDatabase(clock.instant().minus(CONNECTION_KEPT)))
                .query(Integer.class)
                .single();
        if (recent >= MESSAGES_PER_CONNECTION) {
            return false;
        }
        database.sql("insert into contact_sending (connection, sent_at) values (:connection, :now)")
                .param("connection", digest)
                .param("now", Dates.toDatabase(clock.instant()))
                .update();
        return true;
    }

    /** @return faux si cette adresse a déjà reçu un accusé depuis 24 heures, ou si le site en a déjà envoyé vingt */
    boolean countAcknowledgement(String email) {
        return database.sql("""
                        insert into contact_acknowledgement (address, sent_at)
                        select :address, :now
                         where not exists (select 1 from contact_acknowledgement where address = :address and sent_at > :since)
                           and (select count(*) from contact_acknowledgement where sent_at > :since) < :most
                        """)
                .param("address", digests.of("contact-address", mailbox(email).getBytes(StandardCharsets.UTF_8)))
                .param("now", Dates.toDatabase(clock.instant()))
                .param("since", Dates.toDatabase(clock.instant().minus(ADDRESS_KEPT)))
                .param("most", ACKNOWLEDGEMENTS)
                .update() == 1;
    }

    void forgetOld() {
        database.sql("delete from contact_sending where sent_at <= :limit").param("limit", Dates.toDatabase(clock.instant().minus(CONNECTION_KEPT))).update();
        database.sql("delete from contact_acknowledgement where sent_at <= :limit").param("limit", Dates.toDatabase(clock.instant().minus(ADDRESS_KEPT))).update();
    }

    private static byte[] network(String connection) {
        InetAddress address = InetAddress.ofLiteral(connection);
        return address instanceof Inet6Address ? Arrays.copyOf(address.getAddress(), IPV6_NETWORK) : address.getAddress();
    }

    /** « Nom+1@Exemple.fr » arrive dans la même boîte que « nom@exemple.fr ». */
    static String mailbox(String email) {
        String address = email.toLowerCase(Locale.ROOT);
        int at = address.lastIndexOf('@');
        int plus = address.indexOf('+');
        return plus > 0 && plus < at ? address.substring(0, plus) + address.substring(at) : address;
    }
}
