# Umami, avec les corrections de sécurité parues depuis la sortie de son image (SEC-26).
FROM ghcr.io/umami-software/umami:3.5.1
USER root
RUN apk upgrade --no-cache
COPY start.sh setup.mjs setup.sql scripts/
USER nextjs
CMD ["sh", "scripts/start.sh"]
