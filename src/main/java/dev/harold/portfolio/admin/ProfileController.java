package dev.harold.portfolio.admin;

import dev.harold.portfolio.core.Text;
import dev.harold.portfolio.core.profile.Domain;
import dev.harold.portfolio.core.profile.Milestone;
import dev.harold.portfolio.core.profile.Milestones;
import dev.harold.portfolio.core.profile.Skill;
import dev.harold.portfolio.core.profile.Skills;
import dev.harold.portfolio.core.project.Project;
import dev.harold.portfolio.core.project.Projects;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

/** Compétences, expériences et formations (A-03). Il faut une session et son jeton. */
@RestController
@RequestMapping("/api")
class ProfileController {

    record DomainView(UUID id, Text name, String formula, List<SkillView> skills) {
    }

    /** @param used R-21 : elle est reliée à un projet en ligne */
    record SkillView(UUID id, Text name, List<UUID> projects, UUID article, boolean used) {
    }

    record DomainsForm(List<Domain> domains) {
    }

    /** @param place sa place dans son domaine, à partir de zéro */
    record SkillForm(UUID domain, Text name, List<UUID> projects, UUID article, Integer place) {
    }

    private final Skills skills;
    private final Milestones milestones;
    private final Projects projects;
    private final JsonMapper json;

    ProfileController(Skills skills, Milestones milestones, Projects projects, JsonMapper json) {
        this.skills = skills;
        this.milestones = milestones;
        this.projects = projects;
        this.json = json;
    }

    /** Les domaines, avec leurs compétences, dans l'ordre du site. */
    @GetMapping("/domains")
    List<DomainView> domains() {
        Set<UUID> online = projects.online().stream().map(Project::id).collect(Collectors.toSet());
        List<Skill> all = skills.all();
        return skills.domains().stream()
                .map(domain -> new DomainView(domain.id(), domain.name(), domain.formula(), all.stream().filter(skill -> skill.domain().equals(domain.id()))
                        .map(skill -> new SkillView(skill.id(), skill.name(), skill.projects(), skill.article(), skill.isUsedIn(online))).toList()))
                .toList();
    }

    /** La liste entière, dans son nouvel ordre. Chaque nom existe dans les deux langues. */
    @PostMapping("/domains")
    List<DomainView> replaceDomains(@RequestBody DomainsForm form, HttpServletRequest request) {
        List<Domain> wanted = form.domains() == null ? List.of() : form.domains().stream().filter(Objects::nonNull).toList();
        Texts.of(json.writeValueAsString(wanted));
        if (wanted.stream().anyMatch(domain -> domain.name().fr().isBlank() || domain.name().en().isBlank())) {
            throw new ProblemException(Problem.of("NAME_MISSING"));
        }
        skills.replaceDomains(wanted, RequestVisitor.of(request).deviceName());
        return domains();
    }

    @PostMapping("/skills")
    List<DomainView> addSkill(@RequestBody SkillForm form, HttpServletRequest request) {
        return saveSkill(null, form, request);
    }

    @PostMapping("/skills/{id}")
    List<DomainView> changeSkill(@PathVariable UUID id, @RequestBody SkillForm form, HttpServletRequest request) {
        return saveSkill(id, form, request);
    }

    private List<DomainView> saveSkill(UUID id, SkillForm form, HttpServletRequest request) {
        Texts.of(json.writeValueAsString(form));
        List<UUID> used = form.projects() == null ? List.of() : form.projects().stream().filter(Objects::nonNull).toList();
        int place = form.place() == null ? Integer.MAX_VALUE : form.place();
        skills.save(new Skill(id, form.domain(), form.name(), used, form.article()), place, RequestVisitor.of(request).deviceName());
        return domains();
    }

    @PostMapping("/skills/{id}/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteSkill(@PathVariable UUID id, HttpServletRequest request) {
        skills.delete(id, RequestVisitor.of(request).deviceName());
    }

    /** Expériences et formations, de la plus récente à la plus ancienne. */
    @GetMapping("/milestones")
    List<Milestone> milestones() {
        return milestones.all();
    }

    /** En ligne si elle est complète et que Harold le demande. Sinon, elle attend en brouillon. */
    @PostMapping("/milestones")
    Milestone addMilestone(@RequestBody Milestone milestone, HttpServletRequest request) {
        return saveMilestone(null, milestone, request);
    }

    @PostMapping("/milestones/{id}")
    Milestone changeMilestone(@PathVariable UUID id, @RequestBody Milestone milestone, HttpServletRequest request) {
        return saveMilestone(id, milestone, request);
    }

    /** L'adresse décide de la ligne qui change, jamais l'identifiant reçu avec les textes. */
    private Milestone saveMilestone(UUID id, Milestone form, HttpServletRequest request) {
        Texts.of(json.writeValueAsString(form));
        return milestones.save(new Milestone(id, form.kind(), form.title(), form.description(), form.organisation(), form.city(), form.start(),
                form.end(), form.online()), RequestVisitor.of(request).deviceName());
    }

    @PostMapping("/milestones/{id}/withdraw")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void withdrawMilestone(@PathVariable UUID id, HttpServletRequest request) {
        milestones.withdraw(id, RequestVisitor.of(request).deviceName());
    }

    @PostMapping("/milestones/{id}/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteMilestone(@PathVariable UUID id, HttpServletRequest request) {
        milestones.delete(id, RequestVisitor.of(request).deviceName());
    }
}
