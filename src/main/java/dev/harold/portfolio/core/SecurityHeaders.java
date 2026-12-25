package dev.harold.portfolio.core;

import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.web.header.writers.ContentSecurityPolicyHeaderWriter;
import org.springframework.security.web.header.writers.DelegatingRequestMatcherHeaderWriter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.header.writers.frameoptions.XFrameOptionsHeaderWriter;
import org.springframework.security.web.header.writers.frameoptions.XFrameOptionsHeaderWriter.XFrameOptionsMode;
import org.springframework.security.web.util.matcher.NegatedRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

/** SEC-10 : ce que le navigateur a le droit de faire, sur le site public comme dans l'administration. */
public final class SecurityHeaders {

    /** Seuls les fichiers du site s'exécutent, et aucun autre site ne peut l'afficher dans un cadre. */
    public static final String CONTENT_POLICY = String.join("; ",
            "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'", "font-src 'self'", "connect-src 'self'",
            "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'");

    /** L'administration affiche l'aperçu d'un brouillon dans un cadre. */
    private static final String ADMIN_POLICY = CONTENT_POLICY + "; frame-src 'self'";
    /** L'aperçu est la seule page qui s'affiche dans un cadre, et seulement dans celui de l'administration. */
    private static final String PREVIEW_POLICY = CONTENT_POLICY.replace("frame-ancestors 'none'", "frame-ancestors 'self'");

    private SecurityHeaders() {
    }

    public static HeadersConfigurer<HttpSecurity> apply(HeadersConfigurer<HttpSecurity> headers) {
        return withReferrer(headers.contentSecurityPolicy(policy -> policy.policyDirectives(CONTENT_POLICY)));
    }

    /** @param isPreview reconnaît l'aperçu d'un brouillon */
    public static HeadersConfigurer<HttpSecurity> applyToAdministration(HeadersConfigurer<HttpSecurity> headers, RequestMatcher isPreview) {
        var others = new NegatedRequestMatcher(isPreview);
        return withReferrer(headers)
                .frameOptions(HeadersConfigurer.FrameOptionsConfig::disable)
                .addHeaderWriter(new DelegatingRequestMatcherHeaderWriter(others, new ContentSecurityPolicyHeaderWriter(ADMIN_POLICY)))
                .addHeaderWriter(new DelegatingRequestMatcherHeaderWriter(others, new XFrameOptionsHeaderWriter(XFrameOptionsMode.DENY)))
                .addHeaderWriter(new DelegatingRequestMatcherHeaderWriter(isPreview, new ContentSecurityPolicyHeaderWriter(PREVIEW_POLICY)))
                .addHeaderWriter(new DelegatingRequestMatcherHeaderWriter(isPreview, new XFrameOptionsHeaderWriter(XFrameOptionsMode.SAMEORIGIN)));
    }

    private static HeadersConfigurer<HttpSecurity> withReferrer(HeadersConfigurer<HttpSecurity> headers) {
        return headers.referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN));
    }
}
