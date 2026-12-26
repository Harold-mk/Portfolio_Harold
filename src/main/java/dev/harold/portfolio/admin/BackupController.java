package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.backup.Backups;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** U-15 : la ligne « Sauvegarde » de Réglages. */
@RestController
class BackupController {

    private final Backups backups;

    BackupController(Backups backups) {
        this.backups = backups;
    }

    @GetMapping("/api/backup")
    Backups.Status status() {
        return backups.status();
    }
}
