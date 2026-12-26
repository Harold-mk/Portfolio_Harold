package dev.harold.portfolio;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.scheduling.config.ScheduledTaskHolder;

/** Les autres tests éteignent les tâches régulières. Celui-ci démarre le site comme il tourne vraiment. */
@SpringBootTest(properties = {"regular-tasks=true", "mail.port=1"})
@Import(TestDatabase.class)
class RegularTasksTests {

    @Autowired
    private ScheduledTaskHolder tasks;

    @Test
    @DisplayName("Tâches régulières : le site démarre avec elles, et chacune a son heure")
    void startsWithItsRegularTasks() {
        assertThat(tasks.getScheduledTasks()).isNotEmpty().allMatch(task -> task.nextExecution() != null);
    }
}
