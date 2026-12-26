package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockServletContext;

/** Sur l'ordinateur, l'administration n'est pas chiffrée. Ce réglage du site en ligne se vérifie donc à part. */
class SecureCookiesTests {

    @ParameterizedTest(name = "{0} : {1}")
    @CsvSource({"https://admin.example.com, true", "http://admin.localhost:8080, false"})
    @DisplayName("SEC-04 : en ligne, les deux cookies ne voyagent que par une connexion chiffrée")
    void cookiesNeedEncryptionOnline(URI address, boolean secure) throws Exception {
        var properties = new AdminProperties(address, URI.create("https://example.com"), URI.create("https://mesures.example.com"));
        var context = new MockServletContext();

        new AdminSecurity().secureSessionCookie(properties).onStartup(context);

        assertThat(context.getSessionCookieConfig().isSecure()).isEqualTo(secure);
        assertThat(RequestVisitor.cookie("jeton", properties.secureCookies()).isSecure()).isEqualTo(secure);
    }
}
