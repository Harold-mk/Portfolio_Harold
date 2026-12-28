# Une machine à l'extérieur du serveur. Nmap y cherche les portes ouvertes (SEC-19).
FROM alpine:3.25
RUN apk add --no-cache nmap curl openssh-client openssl
CMD ["sleep", "infinity"]
