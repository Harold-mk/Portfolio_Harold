#!/bin/sh
set -e
export PATH="$PWD/node_modules/.bin:$PATH"

# Cette clé brouille l'empreinte d'une visite. Neuve à chaque démarrage et jamais écrite : même avec la base, personne ne peut
# refaire une ancienne empreinte (R-24). Un redémarrage compte donc une deuxième fois une personne déjà venue ce jour-là.
APP_SECRET="$(head -c 32 /dev/urandom | base64)"
export APP_SECRET

# Sur le serveur, son compte a un mot de passe (SEC-22).
if [ -s /run/secrets/visits ]; then
    DATABASE_URL="postgresql://visits:$(cat /run/secrets/visits)@visits-database:5432/umami"
    export DATABASE_URL
fi

# Umami met sa base à jour, le projet la prépare, puis seulement Umami répond : aucune visite n'arrive avant.
node scripts/check-db.js
node scripts/setup.mjs
export HOSTNAME=0.0.0.0
exec node server.js
