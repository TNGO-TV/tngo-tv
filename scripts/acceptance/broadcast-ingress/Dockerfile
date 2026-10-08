FROM bluenviron/mediamtx@sha256:00ef3d1a243f3769ca36769b47df241a0c269c83a7735005b817505c49adb651
RUN apk add --no-cache nodejs=24.18.1-r0 python3=3.14.8-r0 openssl=3.5.9-r0
USER 1000:1000
WORKDIR /app
ENTRYPOINT ["node"]
