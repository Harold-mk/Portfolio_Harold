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

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
# Corrections de sécurité parues depuis la sortie de cette image (SEC-26).
RUN apk upgrade --no-cache
# L'application ne tourne pas avec les droits d'administrateur du conteneur.
RUN adduser -D -H site && mkdir /keys && chown site /keys && chmod 700 /keys
# SEC-06 : docker compose exec site access-link
COPY --chmod=755 tools/access-link /usr/local/bin/access-link
USER site
COPY --from=build /build/target/portfolio.jar portfolio.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "portfolio.jar"]
