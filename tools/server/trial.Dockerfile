# La même image du site ou des sauvegardes, qui reconnaît en plus l'autorité inventée des faux services de l'essai.
ARG IMAGE
FROM ${IMAGE}
ARG AUTHORITY
USER root
RUN printf '%s\n' "$AUTHORITY" > /authority.pem && cat /authority.pem >> /etc/ssl/certs/ca-certificates.crt \
    && if command -v keytool > /dev/null; then keytool -importcert -noprompt -cacerts -storepass changeit -alias essai -file /authority.pem; fi
USER site
