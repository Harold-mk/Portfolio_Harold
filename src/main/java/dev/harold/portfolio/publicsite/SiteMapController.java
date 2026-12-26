package dev.harold.portfolio.publicsite;

import java.nio.charset.StandardCharsets;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.server.ResponseStatusException;

/** Le plan du site, et le fichier qui l'annonce aux moteurs de recherche (Q-05). */
@Controller
@ConditionalOnWebApplication
class SiteMapController {

    private static final MediaType XML = new MediaType(MediaType.APPLICATION_XML, StandardCharsets.UTF_8);
    private static final MediaType TEXT = new MediaType(MediaType.TEXT_PLAIN, StandardCharsets.UTF_8);

    private final PreparedPages pages;
    private final SiteMap map;

    SiteMapController(PreparedPages pages, SiteMap map) {
        this.pages = pages;
        this.map = map;
    }

    @GetMapping(SiteMap.PATH)
    ResponseEntity<String> map() {
        String map = pages.map().orElseThrow(() -> new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE));
        return ResponseEntity.ok().contentType(XML).cacheControl(CacheControl.noCache()).body(map);
    }

    @GetMapping("/robots.txt")
    ResponseEntity<String> robots() {
        return ResponseEntity.ok().contentType(TEXT).cacheControl(CacheControl.noCache()).body(map.robots());
    }
}
