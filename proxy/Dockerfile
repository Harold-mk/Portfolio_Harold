# Caddy, la seule porte du site. Il reçoit toutes les visites, et montre « Je reviens vite. » quand le site est arrêté.
FROM golang:1.27.5-alpine AS build
WORKDIR /build
COPY proxy/go.mod proxy/go.sum ./
# go.sum donne l'empreinte de chaque bibliothèque : une archive différente est refusée.
RUN go mod download
COPY proxy/main.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /caddy .

FROM alpine:3.25
# Corrections de sécurité parues depuis la sortie de cette image (SEC-26).
RUN apk upgrade --no-cache
# /data : le dossier où Caddy range ses certificats, sur le serveur.
RUN adduser -D -H caddy && mkdir /data && chown caddy /data && chmod 700 /data
ENV XDG_DATA_HOME=/data
COPY --from=build /caddy /usr/local/bin/caddy
COPY proxy/Caddyfile proxy/Caddyfile.server proxy/site.caddy proxy/settings.caddy /etc/caddy/
# Les mêmes fichiers que le site, pour une page qui ne dépend pas de lui.
COPY src/main/resources/unavailable /srv/pages
COPY src/main/resources/static/assets/css/tokens.css src/main/resources/static/assets/css/components.css src/main/resources/static/assets/css/message.css /srv/unavailable/css/
COPY src/main/resources/static/assets/js/preferences.js src/main/resources/static/assets/js/message.js /srv/unavailable/js/
COPY src/main/resources/static/assets/icons/icon.svg /srv/unavailable/icons/
COPY src/main/resources/static/assets/fonts /srv/unavailable/fonts
USER caddy
EXPOSE 8080
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile"]
