# Fabrique l'interface de l'administration, puis l'application, et ne garde que le nécessaire pour la faire tourner.
FROM node:26-alpine AS admin-ui
WORKDIR /admin-ui
COPY admin-ui/package.json admin-ui/package-lock.json ./
# Aucun script des bibliothèques ne s'exécute pendant leur installation.
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY admin-ui ./
RUN npm run build

FROM eclipse-temurin:25-jdk AS build
WORKDIR /build
# mvnw choisit une autre archive de Maven sans unzip, et son empreinte ne correspondrait plus.
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
COPY .mvn .mvn
COPY mvnw pom.xml ./
# Les bibliothèques changent rarement : cette couche est réutilisée tant que pom.xml ne bouge pas.
RUN ./mvnw -q -B dependency:go-offline
COPY src src
COPY --from=admin-ui /admin-ui/dist src/main/resources/static/assets/admin
RUN ./mvnw -q -B -DskipTests package

# SEC-15 : libvips refait les images. Fabriqué ici, il ne lit que les trois formats du site. Le paquet d'Alpine en lit bien
# d'autres, et l'un de ses composants a une faille publiée.
# Pour changer de version, changer les trois lignes : tools/vulnerabilities/scan.mjs contrôle qu'elles vont ensemble.
FROM eclipse-temurin:25-jre-alpine AS libvips
ARG LIBVIPS_VERSION=8.19.0
ARG LIBVIPS_COMMIT=137905684a6826c2a52430a5e513f87f52c524a6
ARG LIBVIPS_SHA256=a2eb91459bd12bbe25c5a76e186efb410f56291bec4b8939a40f80228c153464
RUN apk add --no-cache build-base meson pkgconf curl glib-dev expat-dev libexif-dev libjpeg-turbo-dev libpng-dev libwebp-dev lcms2-dev
WORKDIR /libvips
RUN curl -fsSL -o /tmp/libvips.tar.xz "https://github.com/libvips/libvips/releases/download/v${LIBVIPS_VERSION}/vips-${LIBVIPS_VERSION}.tar.xz" \
    && echo "${LIBVIPS_SHA256}  /tmp/libvips.tar.xz" | sha256sum -c \
    && tar -xJf /tmp/libvips.tar.xz --strip-components=1
RUN meson setup build --prefix=/usr/local --libdir=lib --buildtype=release --auto-features=disabled \
        -Dmodules=disabled -Dintrospection=disabled -Dcplusplus=false -Ddeprecated=false -Dexamples=false \
        -Dnsgif=false -Dppm=false -Danalyze=false -Dradiance=false \
        -Djpeg=enabled -Dpng=enabled -Dwebp=enabled -Dlcms=enabled -Dexif=enabled \
    && DESTDIR=/built ninja -C build install \
    && mkdir /ready && cp -a /built/usr/local/lib/libvips.so* /ready/ && strip /ready/libvips.so.*.*.*

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
# Corrections de sécurité parues depuis la sortie de cette image (SEC-26).
RUN apk upgrade --no-cache
# L'application ne tourne pas avec les droits d'administrateur du conteneur.
RUN adduser -D -H site && mkdir /keys /files && chown site /keys /files && chmod 700 /keys && chmod 755 /files
# Ce dont libvips a besoin pour lire un JPG, un PNG et un WebP. libexif lit le sens d'une photo de téléphone.
RUN apk add --no-cache libgcc glib expat libexif libjpeg-turbo libpng libwebp libwebpmux libwebpdemux lcms2
COPY --from=libvips /ready/ /usr/local/lib/
# R-22 : les polices de secours sont repérées ici, et non au premier dessin d'une image partagée.
RUN fc-cache -f
# Deux processeurs au plus pour une image : le site répond pendant ce temps.
ENV VIPS_CONCURRENCY=2
# SEC-06 : docker compose exec site access-link
COPY --chmod=755 tools/access-link /usr/local/bin/access-link
# SEC-32 : docker compose exec site close-administration
COPY --chmod=755 tools/close-administration /usr/local/bin/close-administration
# docker compose exec site load-texts /tmp/textes.json
COPY --chmod=755 tools/load-texts /usr/local/bin/load-texts
USER site
COPY --from=build /build/target/portfolio.jar portfolio.jar
EXPOSE 8080
# vips-ffm appelle libvips, qui n'est pas écrit en Java : Java demande de l'autoriser.
ENTRYPOINT ["java", "--enable-native-access=ALL-UNNAMED", "-jar", "portfolio.jar"]
