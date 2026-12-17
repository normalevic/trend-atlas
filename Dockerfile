FROM node:24.21.0-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit
COPY web/ ./web/
RUN npm run build:web

FROM node:24.21.0-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20
WORKDIR /app
COPY src/ ./src/
COPY LICENSE THIRD_PARTY_NOTICES.md ./
COPY web/index.html web/favicon.svg web/favicon-32.png web/apple-touch-icon.png ./web/
COPY web/manifest.json web/icon-192.png web/icon-512.png ./web/
COPY web/demo/ ./web/demo/
COPY --from=build /app/web/dist/ ./web/dist/
RUN install -d -o node -g node /app/data
USER node
ENV TREND_HOST=0.0.0.0 PORT=4173 TREND_DATA_DIR=/app/data
EXPOSE 4173
ENTRYPOINT ["node", "src/main.ts"]
CMD ["serve-demo"]
