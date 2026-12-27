/** Site public : les pages vues par les visiteurs. */
@ApplicationModule(displayName = "Site public", allowedDependencies = {"core", "core :: article", "core :: media", "core :: message", "core :: page", "core :: profile", "core :: project", "core :: settings", "core :: visit"})
package dev.harold.portfolio.publicsite;

import org.springframework.modulith.ApplicationModule;
