package dev.harold.portfolio;

import dev.harold.portfolio.admin.AccessLinkCommand;
import dev.harold.portfolio.admin.CloseAdministrationCommand;
import dev.harold.portfolio.admin.LoadTextsCommand;
import java.nio.file.Path;
import java.util.function.Consumer;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.ApplicationContext;

@SpringBootApplication
@ConfigurationPropertiesScan
public class PortfolioApplication {

    public static void main(String[] args) {
        if (args.length == 1 && AccessLinkCommand.NAME.equals(args[0])) {
            runCommand(application -> application.getBean(AccessLinkCommand.class).run(System.out));
        } else if (args.length == 1 && CloseAdministrationCommand.NAME.equals(args[0])) {
            runCommand(application -> application.getBean(CloseAdministrationCommand.class).run(System.out));
        } else if (args.length == 2 && LoadTextsCommand.NAME.equals(args[0])) {
            runCommand(application -> application.getBean(LoadTextsCommand.class).run(Path.of(args[1]), System.out));
        } else {
            SpringApplication.run(PortfolioApplication.class, args);
        }
    }

    /** La même application, sans son site, le temps d'une commande lancée sur le serveur. */
    private static void runCommand(Consumer<ApplicationContext> command) {
        var builder = new SpringApplicationBuilder(PortfolioApplication.class)
                .web(WebApplicationType.NONE)
                .bannerMode(Banner.Mode.OFF)
                .logStartupInfo(false);
        try (var application = builder.run("--regular-tasks=false", "--logging.level.root=warn")) {
            command.accept(application);
        }
    }
}
