package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.access.DeviceNames;
import dev.harold.portfolio.core.access.Visitor;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.util.WebUtils;

/** L'appareil qui envoie une demande, et le cookie qui le fait reconnaître (SEC-03). */
final class RequestVisitor {

    private static final String COOKIE = "device";

    private RequestVisitor() {
    }

    static Visitor of(HttpServletRequest request) {
        Cookie cookie = WebUtils.getCookie(request, AdminProperties.cookieName(COOKIE, request.isSecure()));
        return new Visitor(cookie == null ? null : cookie.getValue(), DeviceNames.of(request.getHeader(HttpHeaders.USER_AGENT)));
    }

    static ResponseCookie cookie(String deviceToken, boolean secure) {
        return ResponseCookie.from(AdminProperties.cookieName(COOKIE, secure), deviceToken)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Strict")
                .path("/")
                .maxAge(Visitor.RECOGNIZED_FOR)
                .build();
    }
}
