package dev.harold.portfolio.admin;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.concurrent.Semaphore;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Peu de changements à la fois ; les autres attendent leur tour, avant de prendre une connexion à la base.
 * Un changement garde la sienne jusqu'à ce que les pages soient prêtes. Si toutes étaient prises ainsi,
 * la préparation des pages n'en aurait plus, et un visiteur ne pourrait plus envoyer de message (R-04, R-08).
 */
@Configuration(proxyBeanMethods = false)
class ChangeQueue implements WebMvcConfigurer, HandlerInterceptor {

    /** La base accepte dix connexions du site : il en reste six pour les pages et les visiteurs. */
    private static final int AT_ONCE = 4;

    private final Semaphore places = new Semaphore(AT_ONCE, true);

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        // Les deux portes ouvertes sans session restent dehors : un inconnu ne doit pas pouvoir faire attendre Harold.
        registry.addInterceptor(this).addPathPatterns("/api/**").excludePathPatterns("/api/sign-in/**", "/api/access-link");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (isChange(request)) {
            places.acquireUninterruptibly();
        }
        return true;
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception failure) {
        if (isChange(request)) {
            places.release();
        }
    }

    private static boolean isChange(HttpServletRequest request) {
        return HttpMethod.POST.matches(request.getMethod());
    }
}
