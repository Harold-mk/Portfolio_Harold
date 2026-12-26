package dev.harold.portfolio.admin;

import dev.harold.portfolio.admin.AdminProperties.Place;
import jakarta.servlet.http.HttpServletRequest;
import java.lang.reflect.Method;
import org.springframework.boot.webmvc.autoconfigure.WebMvcRegistrations;
import org.springframework.util.ClassUtils;
import org.springframework.web.servlet.mvc.condition.RequestCondition;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** A-01, SEC-19 : les écrans de l'administration ne répondent qu'à son adresse, la porte d'Umami qu'à la sienne, et le site public qu'aux autres. */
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
                return name.startsWith(APPLICATION + ".") ? new HostCondition(properties, placeOf(name)) : null;
            }
        };
    }

    private static Place placeOf(String controller) {
        if (controller.equals(VisitsDoorController.class.getName())) {
            return Place.VISITS;
        }
        return controller.startsWith(ADMIN + ".") ? Place.ADMIN : Place.SITE;
    }

    private record HostCondition(AdminProperties properties, Place place) implements RequestCondition<HostCondition> {

        @Override
        public HostCondition combine(HostCondition other) {
            return other;
        }

        @Override
        public HostCondition getMatchingCondition(HttpServletRequest request) {
            return properties.place(request) == place ? this : null;
        }

        @Override
        public int compareTo(HostCondition other, HttpServletRequest request) {
            return 0;
        }
    }
}
