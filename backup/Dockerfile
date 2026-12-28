# Copie chiffrée du site, chaque nuit, et sa restauration (U-15, V-05, SEC-23).
FROM golang:1.27.5-alpine AS build
WORKDIR /build
COPY go.mod go.sum ./
# go.sum donne l'empreinte de chaque bibliothèque : une archive différente est refusée.
RUN go mod download
COPY rclone.go ./
RUN export CGO_ENABLED=0 && mkdir /programs \
    && go build -trimpath -ldflags "-s -w" -o /programs/rclone . \
    && go build -trimpath -ldflags "-s -w" -o /programs/ filippo.io/age/cmd/age filippo.io/age/cmd/age-keygen

# La même version que la base : pg_dump refuse une base plus récente que lui.
FROM postgres:18.7-alpine
# Corrections de sécurité parues depuis la sortie de cette image (SEC-26). gosu ne sert pas ici.
RUN apk upgrade --no-cache && rm /usr/local/bin/gosu
# Le même numéro que dans l'image du site : il lit ses fichiers, et lui rend des fichiers qu'il peut lire.
RUN adduser -D -H -u 1000 site && mkdir /backups /files /outside && chown site /backups /files /outside && chmod 700 /backups
COPY --from=build /programs/ /usr/local/bin/
COPY --chmod=755 commands/ /usr/local/bin/
USER site
# Un envoi qui échoue est abandonné vite : la copie entière est refaite 15 minutes plus tard.
ENV TZ=Europe/Paris RCLONE_CONFIG=/dev/null RCLONE_RETRIES=2 RCLONE_LOW_LEVEL_RETRIES=2 PGPASSFILE=/tmp/pgpass
ENTRYPOINT []
CMD ["watch-nights"]
