package dev.harold.portfolio;

import dev.harold.portfolio.admin.AccessLinkCommand;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class PortfolioApplication {

    public static void main(String[] args) {
        if (args.length == 1 && AccessLinkCommand.NAME.equals(args[0])) {
            showAccessLink();
        } else {
            SpringApplication.run(PortfolioApplication.class, args);
        }
    }

    /** SEC-06 : la même application, sans son site, le temps d'écrire le lien dans la base. */
    private static void showAccessLink() {
        var command = new SpringApplicationBuilder(PortfolioApplication.class)
                .web(WebApplicationType.NONE)
                .bannerMode(Banner.Mode.OFF)
                .logStartupInfo(false);
        try (var application = command.run("--regular-tasks=false", "--logging.level.root=warn")) {
            application.getBean(AccessLinkCommand.class).run(System.out);
        }
    }
}
