# Une version du site : ses réglages, sa commande, et l'empreinte de chacune de ses images. Rien n'y tourne.
FROM scratch
COPY compose.yaml /release/
COPY server/compose.yaml server/try.yaml /release/server/
COPY --chmod=755 server/portfolio /release/server/
COPY --from=release images.env commit /release/
