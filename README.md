# Portfolio_Harold

Site personnel en construction : un portfolio, un blog et leur administration, en français et en anglais.

## Lancer le site

Il faut [Docker](https://docs.docker.com/get-started/get-docker/). Une commande fabrique le site, crée sa base et attend qu'il réponde :

```
docker compose up --build --wait
```

Le site est alors sur <http://localhost:8080>. Pour l'arrêter : `docker compose down`. Pour effacer aussi la base : `docker compose down --volumes`.

La page <http://localhost:8080/fr/composants> montre les composants communs. Elle n'existe que sur un ordinateur de développement.

## Lancer les tests

| Contrôle | Commande |
| --- | --- |
| Règles, modules et base de données (Java 25 et Docker) | `./mvnw verify` |
| Chrome, Firefox et Safari, accessibilité, captures d'écran | `docker compose up --build --wait` puis `docker compose run --rm browser-tests` |
| Blocage des secrets (Node 26 et [Betterleaks](https://github.com/betterleaks/betterleaks) 1.10.1) | `node --test tools/secrets/` |
| Failles connues des outils (Node 26, Java 25 et [OSV-Scanner](https://github.com/google/osv-scanner)) | `node tools/vulnerabilities/scan.mjs` |
| Failles connues des images, une fois le site lancé | `node tools/vulnerabilities/scan.mjs portfolio-site:latest portfolio-database:latest` |

GitHub lance les mêmes contrôles à chaque envoi.

## Avant le premier commit

Le dépôt refuse un commit qui contient une clé, un mot de passe ou une adresse personnelle. Il faut Betterleaks 1.10.1. Le contrôle s'active une fois par copie du dépôt :

```
git config core.hooksPath .githooks
```

## Organisation

L'application est unique, et découpée en trois modules. Un test échoue si l'un d'eux dépasse ses droits.

| Dossier de `src/main/java/dev/harold/portfolio` | Rôle | Peut utiliser |
| --- | --- | --- |
| `core` | Logique métier : les règles de gestion | Aucun autre module |
| `publicsite` | Pages vues par les visiteurs | `core` |
| `admin` | Administration, à venir | `core` |

- `src/main/resources/db/migration` : les changements de la base, un fichier daté par changement.
- `src/main/resources/templates` et `static` : les pages et les styles, repris du design system du site.
- `browser-tests` : les tests dans les navigateurs.
- `tools` : le blocage des secrets et le contrôle des failles connues.
- `database` : l'image de PostgreSQL, avec ses corrections de sécurité.

Construit avec Spring Boot, Thymeleaf, PostgreSQL et Playwright.

## Licences

Les polices Schibsted Grotesk, Mynerve, Handlee et Noto Sans Math sont sous [SIL Open Font License](https://openfontlicense.org). Leur licence est à côté de chaque fichier, dans `src/main/resources/static/assets/fonts`.
