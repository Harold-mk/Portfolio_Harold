# Portfolio_Harold

Site personnel en construction : un portfolio, un blog et leur administration, en français et en anglais.

## Lancer le site

Il faut [Docker](https://docs.docker.com/get-started/get-docker/). Une commande fabrique le site, crée sa base et attend qu'il réponde :

```
docker compose up --build --wait
```

Le site est alors sur <http://localhost:8080>. Pour l'arrêter : `docker compose down`. Pour effacer aussi la base, les accès, les images et les e-mails : `docker compose down --volumes`.

L'administration est sur <http://admin.localhost:8080>. Elle s'ouvre avec un mot de passe et le code d'une application comme Google Authenticator. Au premier accès, ou si l'un des deux est perdu, cette commande affiche un lien vers leurs réglages, valable 15 minutes et une seule fois :

```
docker compose exec site access-link
```

Les textes des pages s'écrivent dans l'administration, rubrique Pages. Un fichier préparé peut les remplir une première fois, sans jamais remplacer un texte déjà écrit. La variable `TEXTS` donne son adresse. Le site d'essai s'en sert : `browser-tests/texts.json` montre sa forme.

```
docker compose run --rm load-texts
```

Les e-mails du site ne partent pas : une messagerie d'essai les garde sur l'ordinateur, sur <http://localhost:8025>.

Umami compte les visites, sans cookie et sans garder d'adresse. Il s'ouvre depuis l'administration, dans Réglages.

La page <http://localhost:8080/fr/composants> montre les composants communs. Elle n'existe que sur un ordinateur de développement.

## Garder et restaurer le site

Une copie chiffrée part chaque nuit à 3 h 30 : les textes, les messages, les images, le CV et les visites. Elle ne s'ouvre qu'avec une clé, créée une seule fois et montrée une seule fois. Le site n'en garde rien : elle se range ailleurs, dans un gestionnaire de mots de passe. Sur un ordinateur, le dossier `copies` joue le rôle du stockage extérieur.

| Besoin | Commande |
| --- | --- |
| Créer la clé, avant la première copie | `docker compose exec backup create-key` |
| Faire une copie tout de suite | `docker compose exec backup make-copy` |
| Voir les copies, puis en remettre une dans un site vide | `docker compose run --rm restore`, puis `docker compose run --rm restore <copie>` |
| Chiffrer un dossier de documents privés, puis le rouvrir | `docker compose run --rm private-copy`, puis `docker compose run --rm private-copy open <fichier>` |
| Fermer l'administration en cas d'incident, sans fermer le site | `docker compose exec site close-administration` |

Une restauration refuse un site qui a déjà un contenu. Les accès ne sont pas dans la copie : ils se refont ensuite avec `access-link`.

## Mettre le site en ligne

Quand tous les contrôles de la branche principale ont réussi, GitHub fabrique les images et les range dans son registre. Le serveur ne fabrique rien et ne reçoit pas le code. GitHub n'a aucune clé du serveur : une mise en ligne se lance à la main, depuis le serveur.

Il faut un serveur Ubuntu 26.04 neuf, et un compte qui s'ouvre avec une clé. Un seul fichier s'y copie à la main. Il ferme les mots de passe, règle le pare-feu et les corrections de chaque nuit, puis installe Docker et la commande `portfolio` :

```
scp server/prepare <serveur>:
ssh -t <serveur> sudo bash prepare
```

| Besoin | Commande, sur le serveur |
| --- | --- |
| Donner l'adresse du site et le dossier des copies | `portfolio settings` |
| Donner ou changer une clé, sans l'afficher | `portfolio key mail`, `outside`, `heartbeat`, `site` ou `databases` |
| Réserver le site à une connexion, puis l'ouvrir à tous | `portfolio only <adresse>`, puis `portfolio open` |
| Essayer la dernière version à côté du site, avec une copie de ses contenus | `portfolio try`, puis `portfolio try stop` |
| Installer la dernière version, après une copie | `portfolio update` |
| Revenir à la version précédente | `portfolio back` |
| Voir la version, la dernière copie, le disque et les corrections du système | `portfolio status` |

Si une nouvelle version ne démarre pas, la précédente revient seule. `portfolio`, sans rien d'autre, montre toutes les commandes.

L'adresse du site et les clés restent sur le serveur, dans `/srv/portfolio`. Aucune n'est dans ce dépôt.

## Lancer les tests

| Contrôle | Commande |
| --- | --- |
| Règles, modules et base de données (Java 25 et Docker) | `./mvnw verify` |
| Chrome, Firefox et Safari, accessibilité, captures d'écran | `docker compose build` puis `docker compose run --rm browser-tests` |
| Vitesse sur un téléphone, avec Lighthouse, sans rien lancer d'autre | `docker compose run --rm browser-tests speed.spec --no-deps` |
| Blocage des secrets (Node 26 et [Betterleaks](https://github.com/betterleaks/betterleaks) 1.10.1) | `node --test tools/secrets/` |
| Failles connues des outils (Node 26, Java 25 et [OSV-Scanner](https://github.com/google/osv-scanner)) | `node tools/vulnerabilities/scan.mjs` |
| Failles connues des images, une fois le site lancé | `node tools/vulnerabilities/scan.mjs portfolio-site:latest portfolio-database:latest portfolio-proxy:latest portfolio-umami:latest portfolio-backup:latest portfolio-mail:latest` |
| Sauvegarde et restauration, sur deux sites jetables | `docker compose build` puis `node --test tools/backup/` |
| Serveur, sur un faux serveur jetable : accès, portes, clés, HTTPS, mises à jour | `docker compose build` puis `node --test tools/server/` |

Les tests du navigateur ont leur propre site et leur propre base : le compte créé sur l'ordinateur ne change pas. GitHub lance les mêmes contrôles à chaque envoi, et cherche les failles connues chaque nuit.

Un dernier examen se lance à la main, car il est long. [ZAP](https://www.zaproxy.org) y joue le rôle d'un pirate : il attaque chaque page et chaque action de l'administration, sur un site jetable rempli de contenus inventés et privé d'Internet. La deuxième commande efface ce site.

```
docker compose -p portfolio-attack -f compose.yaml -f tools/attack/compose.yaml --profile tests run --rm browser-tests
docker compose -p portfolio-attack -f compose.yaml -f tools/attack/compose.yaml --profile tests down --volumes
```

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
| `admin` | Administration : connexion, contenus et réglages | `core`, et `publicsite` pour les aperçus |

- `src/main/resources/db/migration` : les changements de la base, un fichier daté par changement.
- `src/main/resources/templates` et `static` : les pages et les styles, repris du design system du site.
- `static/assets/avatar` et `static/assets/js/avatar*.js` : l'avatar de l'accueil. Son image fixe s'affiche avec la page. Les images de ses gestes, calculées d'avance, se chargent ensuite, en deux tailles.
- `static/assets/js/chart.js` : les graphiques des articles. Le même script les trace sur le site, dans l'aperçu et dans l'éditeur.
- `static/assets/logos` : les logos de LinkedIn et de GitHub, dans leurs fichiers officiels. Ils mènent à un profil et ne se recolorent pas.
- `admin-ui` : les écrans de l'administration. Docker les fabrique avec le site. L'éditeur d'un article ne se charge qu'à son ouverture.
- `browser-tests` : les tests dans les navigateurs.
- `tools` : le blocage des secrets, le contrôle des failles connues, l'examen de sécurité, l'essai de restauration et celui du serveur.
- `proxy` : Caddy, la seule porte du site. Il montre « Je reviens vite. » quand le site ne répond pas.
- `server` : la préparation du serveur, sa commande `portfolio`, et ce qui change là-bas dans `compose.yaml`.
- `umami` : la mesure des visites.
- `backup` : les copies chiffrées et leur restauration.
- `database` et `mail` : les images de PostgreSQL et de la messagerie d'essai, avec leurs corrections de sécurité.

Construit avec Spring Boot, Spring Security, Thymeleaf, React, Tiptap, KaTeX, OWASP Java HTML Sanitizer, PostgreSQL, Caddy, Umami, age, rclone, libvips, PDFBox, Playwright, Lighthouse et ZAP.

## Licences

Tous droits réservés. Le code est public pour être lu. Toute réutilisation, même partielle, demande mon accord écrit : voir [LICENSE](LICENSE). Ce qui suit n'est pas à moi et garde sa propre licence.

Les polices Schibsted Grotesk, Mynerve, Handlee et Noto Sans Math sont sous [SIL Open Font License](https://openfontlicense.org). Leur licence est à côté de chaque fichier, dans `src/main/resources/static/assets/fonts`. Les versions qui dessinent l'image des liens partagés, dans `src/main/resources/share`, suivent les mêmes licences.

Les logos LinkedIn et GitHub appartiennent à leurs marques, avec leurs propres règles : [LinkedIn](https://brand.linkedin.com/in-logo) et [GitHub](https://brand.github.com/foundations/logo).

La liste des mots de passe volés vient de [SecLists](https://github.com/danielmiessler/SecLists), sous licence MIT. Le dépôt n'en garde que des empreintes. `tools/stolen-passwords/build.mjs` les refait.
