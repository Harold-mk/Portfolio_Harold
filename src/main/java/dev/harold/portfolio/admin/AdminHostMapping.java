package dev.harold.portfolio.admin;

import jakarta.servlet.http.HttpServletRequest;
import java.lang.reflect.Method;
import org.springframework.boot.webmvc.autoconfigure.WebMvcRegistrations;
import org.springframework.util.ClassUtils;
import org.springframework.web.servlet.mvc.condition.RequestCondition;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** A-01 : les écrans de l'administration ne répondent qu'à son adresse, et ceux du site public qu'aux autres. */
class AdminHostMapping implements WebMvcRegistrations {

    private static final String ADMIN = ClassUtils.getPackageName(AdminHostMapping.class);
    private static final String APPLICATION = ClassUtils.getPackageName(ADMIN);

    private final AdminProperties properties;

    AdminHostMapping(AdminProperties properties) {
        this.properties = properties;
    }

    @Override
    public RequestMappingHandlerMapping getRequestMappingHandlerMapping() {
        return new RequestMappingHandlerMapping() {
            @Override
            protected RequestCondition<?> getCustomMethodCondition(Method method) {
                String name = method.getDeclaringClass().getName();
                // La réponse à une erreur reste commune aux deux adresses. Sa page, elle, suit l'adresse (AdminErrorPages).
                return name.startsWith(APPLICATION + ".") ? new HostCondition(properties, name.startsWith(ADMIN + ".")) : null;
            }
        };
    }

    private record HostCondition(AdminProperties properties, boolean admin) implements RequestCondition<HostCondition> {

        @Override
        public HostCondition combine(HostCondition other) {
            return other;
        }

        @Override
        public HostCondition getMatchingCondition(HttpServletRequest request) {
            return properties.isAdminHost(request) == admin ? this : null;
        }

        @Override
        public int compareTo(HostCondition other, HttpServletRequest request) {
            return 0;
        }
    }
}
