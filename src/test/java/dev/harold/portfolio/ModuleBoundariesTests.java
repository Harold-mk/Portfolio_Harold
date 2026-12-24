package dev.harold.portfolio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.tngtech.archunit.core.importer.ImportOption;
import dev.harold.invalid.InvalidApplication;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;
import org.springframework.modulith.core.Violations;

class ModuleBoundariesTests {

    private final ApplicationModules modules = ApplicationModules.of(PortfolioApplication.class);

    @Test
    @DisplayName("Modules : l'application a trois modules, et chacun respecte ses droits")
    void threeModulesRespectTheirBoundaries() {
        assertThat(modules.stream().map(module -> module.getIdentifier().toString()))
                .containsExactlyInAnyOrder("core", "publicsite", "admin");
        modules.verify();
    }

    @Test
    @DisplayName("Modules : le contrôle échoue si la logique métier utilise le site public")
    void rejectsAForbiddenDependency() {
        // Les classes de test sont ignorées par défaut : ici, ce sont elles qu'il faut contrôler.
        ImportOption includingTests = location -> true;
        assertThatThrownBy(() -> ApplicationModules.of(InvalidApplication.class, includingTests).verify())
                .isInstanceOf(Violations.class)
                .hasMessageContaining("core")
                .hasMessageContaining("publicsite");
    }
}
