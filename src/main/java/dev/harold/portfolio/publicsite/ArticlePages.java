package dev.harold.portfolio.publicsite;

import dev.harold.portfolio.core.Language;
import dev.harold.portfolio.core.article.Article;
import dev.harold.portfolio.core.article.Articles;
import org.springframework.stereotype.Component;

/** Prépare la page d'un article : la même pour un visiteur et pour l'aperçu de l'administration (A-06). */
@Component
public class ArticlePages {

    private final Articles articles;

    ArticlePages(Articles articles) {
        this.articles = articles;
    }

    /** L'adresse d'un article dans le site. Sa fin est la même dans les deux langues, car son titre reste en français. */
    public String path(Article article, Language language) {
        return SitePage.BLOG.path(language) + "/" + articles.futureSlug(article);
    }
}
