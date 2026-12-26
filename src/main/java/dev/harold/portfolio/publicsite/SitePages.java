package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.media.CurriculumVitae;
import dev.harold.portfolio.core.message.ContactDesk;
import dev.harold.portfolio.core.message.ContactForm;
import dev.harold.portfolio.core.message.MessageSubjects;
import dev.harold.portfolio.core.page.EditablePage;
import dev.harold.portfolio.core.page.PageContent;
import dev.harold.portfolio.core.page.Pages;
import dev.harold.portfolio.core.profile.Domain;
import dev.harold.portfolio.core.profile.Skill;
import dev.harold.portfolio.core.profile.Skills;
import dev.harold.portfolio.core.project.Project;
import dev.harold.portfolio.core.settings.SiteSettings;
import dev.harold.portfolio.core.settings.SiteSettings.Setting;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import org.springframework.ui.Model;

/** Réunit les textes d'une page et les contenus qu'elle montre, pour un visiteur ou pour l'aperçu de l'administration (A-06). */
@Component
public class SitePages {

    /** Une page que Harold n'a pas encore écrite. */
    private static final PageContent NOTHING = new PageContent(Map.of(), true);

    /** Le gabarit de la page Contact. */
    static final String CONTACT = "pages/contact";
    /** La place de la marque, dans la page préparée. Elle a la longueur d'une marque, donc rien d'autre ne bouge. */
    static final String BLANK_MARK = "-".repeat(ContactDesk.MARK_LENGTH);

    private final Pages pages;
    private final PageFrame frame;
    private final ProjectPages projects;
    private final ArticlePages articles;
    private final Skills skills;
    private final Career career;
    private final CurriculumVitae cv;
    private final MessageSubjects subjects;
    private final SiteSettings settings;

    SitePages(Pages pages, PageFrame frame, ProjectPages projects, ArticlePages articles, Skills skills, Career career, CurriculumVitae cv, MessageSubjects subjects,
              SiteSettings settings) {
        this.pages = pages;
        this.frame = frame;
        this.projects = projects;
        this.articles = articles;
        this.skills = skills;
        this.career = career;
        this.cv = cv;
        this.subjects = subjects;
        this.settings = settings;
    }

    /** La page en ligne. @return le nom de son gabarit */
    String fill(Model model, SitePage page, PageContent written, Language language) {
        return fill(model, page, written == null ? NOTHING : written, language, PublicImageController.FOLDER);
    }

    /**
     * Les textes en cours, comme un visiteur les verra. Une traduction absente reste en français, soulignée.
     *
     * @param folder l'adresse des images dans l'administration
     * @param paths  les adresses de l'aperçu, pour le lien qui change la langue
     * @return le nom du gabarit
     */
    public String preview(Model model, EditablePage edited, Language language, String folder, Map<Language, String> paths) {
        SitePage page = SitePage.valueOf(edited.name());
        frame.fillPreview(model, language, page, frame.signed(frame.name(page, language), language), paths);
        return fill(model, page, pages.get(edited).draft(), language, folder);
    }

    private String fill(Model model, SitePage page, PageContent content, Language language, String folder) {
        // Tant qu'une page n'est pas écrite, son nom dans le menu lui sert de titre.
        String name = frame.name(page, language);
        Words title = content.text(EditablePage.TITLE).isEmpty() ? new Words(name, false) : Words.of(content.text(EditablePage.TITLE), language);
        return switch (page) {
            case HOME -> {
                model.addAttribute("home", home(content, title, language, folder));
                yield "pages/home";
            }
            case ABOUT -> {
                model.addAttribute("about", about(content, title, language, folder));
                yield "pages/about";
            }
            case WORK -> {
                model.addAttribute("work", work(content, title, language, folder));
                yield "pages/work";
            }
            case BLOG -> {
                model.addAttribute("blog", articles.blog(title, Words.of(content.text(EditablePage.PHRASE), language), language, folder));
                yield "pages/blog";
            }
            case CONTACT -> {
                model.addAttribute("contact", contact(content, title, language));
                model.addAttribute("reply", ContactReply.blank(BLANK_MARK));
                yield CONTACT;
            }
            case LEGAL_NOTICE, PRIVACY_POLICY -> {
                model.addAttribute("heading", name);
                model.addAttribute("legal", LegalPage.of(page, frame.owner(language), language));
                yield page == SitePage.LEGAL_NOTICE ? "pages/legal-notice" : "pages/privacy-policy";
            }
            case COMPONENTS -> throw new IllegalArgumentException("La page des composants n'a pas de contenu");
        };
    }

    // ---------- accueil ----------

    private HomePage home(PageContent content, Words title, Language language, String folder) {
        Set<UUID> filled = skills.all().stream().map(Skill::domain).collect(Collectors.toSet());
        return new HomePage(title, Words.of(content.text(EditablePage.PHRASE), language),
                content.searchShown() ? Words.of(content.text(EditablePage.SEARCH), language) : Words.NONE,
                cv.current().isPresent(), Words.of(content.text(EditablePage.GOAL), language),
                skills.domains().stream().filter(domain -> filled.contains(domain.id()))
                        .map(domain -> new HomePage.DomainLine(Words.of(domain.name(), language).text(), domain.formula())).toList(),
                projects.cards(featured(projects.online()), language, folder),
                articles.cards(language, folder).stream().limit(HomePage.LATEST_ARTICLES).toList());
    }

    /** V-10 : ceux que Harold a choisis, dans son ordre, puis les plus récents. */
    private static List<Project> featured(List<Project> recentFirst) {
        Stream<Project> chosen = recentFirst.stream().filter(project -> project.homePlace() > 0).sorted(Comparator.comparingInt(Project::homePlace));
        return Stream.concat(chosen, recentFirst.stream().filter(project -> project.homePlace() == 0)).limit(HomePage.FEATURED).toList();
    }

    // ---------- À propos ----------

    private AboutPage about(PageContent content, Words title, Language language, String folder) {
        PageContent home = online(EditablePage.HOME);
        List<Skill> all = skills.all();
        Set<UUID> used = all.stream().flatMap(skill -> skill.projects().stream()).collect(Collectors.toSet());
        List<ProjectCard> proofs = projects.cards(projects.online().stream().filter(project -> used.contains(project.id())).toList(), language, folder);
        Map<UUID, String> addresses = articles.addresses(language);
        return new AboutPage(title, Words.of(content.text(EditablePage.PHRASE), language), cv.current().isPresent(),
                Words.of(content.text(EditablePage.STORY), language).paragraphs(), career.education(language),
                Stream.of("rigour", "excellence", "sharing", "curiosity")
                        .map(key -> new AboutPage.Value(key, Words.of(content.text(EditablePage.VALUES + key), language))).filter(value -> !value.text().isEmpty()).toList(),
                skills.domains().stream().map(domain -> domain(domain, all, proofs, addresses, language)).filter(domain -> !domain.proven().isEmpty() || !domain.known().isEmpty()).toList(),
                proofs, Words.of(home.text(EditablePage.GOAL), language), home.searchShown() ? search(content, language) : List.of());
    }

    private static AboutPage.SkillDomain domain(Domain domain, List<Skill> all, List<ProjectCard> proofs, Map<UUID, String> articles, Language language) {
        Set<UUID> online = proofs.stream().map(ProjectCard::id).collect(Collectors.toSet());
        Map<Boolean, List<Skill>> groups = all.stream().filter(skill -> skill.domain().equals(domain.id())).collect(Collectors.partitioningBy(skill -> skill.isUsedIn(online)));
        return new AboutPage.SkillDomain(Words.of(domain.name(), language).text(),
                groups.get(true).stream().map(skill -> new AboutPage.ProvenSkill(Words.of(skill.name(), language).text(),
                        proofs.stream().filter(project -> skill.projects().contains(project.id())).toList())).toList(),
                groups.get(false).stream().map(skill -> new AboutPage.KnownSkill(Words.of(skill.name(), language).text(),
                        skill.article() == null ? null : articles.get(skill.article()))).toList());
    }

    private static List<AboutPage.SearchLine> search(PageContent content, Language language) {
        return Stream.of(EditablePage.INTERNSHIP, EditablePage.APPRENTICESHIP, EditablePage.SECTORS)
                .map(field -> new AboutPage.SearchLine(field.substring(field.lastIndexOf('.') + 1),
                        Words.of(content.text(field + EditablePage.VALUE), language), Words.of(content.text(field + EditablePage.DETAIL), language)))
                .filter(line -> !line.value().isEmpty()).toList();
    }

    // ---------- Réalisations ----------

    private WorkPage work(PageContent content, Words title, Language language, String folder) {
        List<ProjectCard> cards = projects.cards(projects.online(), language, folder);
        Set<UUID> kinds = cards.stream().flatMap(card -> card.kinds().stream()).collect(Collectors.toSet());
        PageContent home = online(EditablePage.HOME);
        return new WorkPage(title, Words.of(content.text(EditablePage.PHRASE), language), projects.filters(kinds, language), cards, career.experiences(language),
                home != NOTHING && home.searchShown(), Words.of(online(EditablePage.ABOUT).text(EditablePage.INTERNSHIP + EditablePage.DETAIL), language));
    }

    // ---------- contact ----------

    private ContactPage contact(PageContent content, Words title, Language language) {
        return new ContactPage(title, Words.of(content.text(EditablePage.PHRASE), language),
                subjects.all().stream().map(subject -> new ContactPage.Choice(subject.id(), Words.of(subject.name(), language).text(), subject.other())).toList(),
                settings.get(Setting.EMAIL), settings.get(Setting.LINKEDIN), settings.get(Setting.GITHUB), cv.current().isPresent(),
                new ContactPage.Longest(ContactForm.LONGEST_LINE, ContactForm.LONGEST_EMAIL, ContactForm.LONGEST_MESSAGE));
    }

    private PageContent online(EditablePage page) {
        return pages.online(page).orElse(NOTHING);
    }
}
