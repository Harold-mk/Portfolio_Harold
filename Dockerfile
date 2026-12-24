# Fabrique l'application, puis ne garde que le nécessaire pour la faire tourner.
FROM eclipse-temurin:25-jdk AS build
WORKDIR /build
# mvnw choisit une autre archive de Maven sans unzip, et son empreinte ne correspondrait plus.
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
COPY .mvn .mvn
COPY mvnw pom.xml ./
# Les bibliothèques changent rarement : cette couche est réutilisée tant que pom.xml ne bouge pas.
RUN ./mvnw -q -B dependency:go-offline
COPY src src
RUN ./mvnw -q -B -DskipTests package

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
# Corrections de sécurité parues depuis la sortie de cette image (SEC-26).
RUN apk upgrade --no-cache
# L'application ne tourne pas avec les droits d'administrateur du conteneur.
RUN adduser -D -H site
USER site
COPY --from=build /build/target/portfolio.jar portfolio.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "portfolio.jar"]
