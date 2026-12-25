# PostgreSQL, avec les corrections de sécurité parues depuis la sortie de son image (SEC-26).
FROM postgres:19.0-alpine
# gosu ne sert qu'à quitter les droits d'administrateur. La base démarre sans eux, il devient inutile.
RUN apk upgrade --no-cache && rm /usr/local/bin/gosu
USER postgres
