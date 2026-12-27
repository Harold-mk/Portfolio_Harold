package dev.harold.portfolio.admin;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.net.URI;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockHttpServletRequest;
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
        assertThat(context.getSessionCookieConfig().getName()).isEqualTo(secure ? "__Host-session" : "session");
    }

    @Test
    @DisplayName("SEC-03, SEC-33 : en ligne, un appareil n'est reconnu qu'au cookie que le navigateur protège le mieux")
    void deviceIsKnownByItsProtectedCookie() {
        var request = new MockHttpServletRequest();
        request.setSecure(true);
        request.setCookies(new Cookie("device", "posé par une autre adresse"));
        assertThat(RequestVisitor.of(request).deviceToken()).isNull();

        var given = RequestVisitor.cookie("jeton", true);
        assertThat(given.toString()).startsWith("__Host-device=jeton; Path=/;").contains("Secure", "HttpOnly", "SameSite=Strict").doesNotContain("Domain");
        request.setCookies(new Cookie(given.getName(), given.getValue()));
        assertThat(RequestVisitor.of(request).deviceToken()).isEqualTo("jeton");
    }
}
