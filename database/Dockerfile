# PostgreSQL, avec les corrections de sécurité parues depuis la sortie de son image (SEC-26).
FROM postgres:18.7-alpine
# gosu ne sert qu'à quitter les droits d'administrateur. La base démarre sans eux, il devient inutile.
RUN apk upgrade --no-cache && rm /usr/local/bin/gosu
# SEC-22 : le site et les autres conteneurs n'entrent qu'avec des comptes aux droits limités.
COPY accounts.sql pg_hba.conf pg_hba_passwords.conf /etc/portfolio/
COPY --chmod=755 prepare-accounts start-database /usr/local/bin/
RUN ln -s /usr/local/bin/prepare-accounts /docker-entrypoint-initdb.d/accounts.sh
USER postgres
ENTRYPOINT ["start-database"]
CMD ["postgres", "-c", "hba_file=/etc/portfolio/pg_hba.conf"]
