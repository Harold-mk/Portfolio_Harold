/** Administration : réservée à Harold, à sa propre adresse (A-01). */
@ApplicationModule(displayName = "Administration", allowedDependencies = {"core", "core :: access", "core :: article", "core :: backup", "core :: journal", "core :: media", "core :: message", "core :: page", "core :: profile",
        "core :: project", "core :: settings", "publicsite"})
package dev.harold.portfolio.admin;

import org.springframework.modulith.ApplicationModule;
