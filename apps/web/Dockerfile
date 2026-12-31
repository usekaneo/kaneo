# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM node:24.22.2-alpine AS builder

RUN apk add --no-cache python3 make g++ && \
  corepack enable

WORKDIR /app

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json vite.config.ts ./
COPY patches ./patches
COPY apps/web/package.json ./apps/web/
COPY packages/typescript-config/package.json ./packages/typescript-config/
COPY packages/libs/package.json ./packages/libs/
COPY packages/calendar/package.json ./packages/calendar/
COPY packages/permissions/package.json ./packages/permissions/
COPY packages/editor/package.json ./packages/editor/
COPY packages/plugin-sdk/package.json ./packages/plugin-sdk/

RUN pnpm install --frozen-lockfile

COPY packages/typescript-config ./packages/typescript-config
COPY packages/libs ./packages/libs
COPY packages/calendar ./packages/calendar
COPY packages/permissions ./packages/permissions
COPY packages/editor ./packages/editor
COPY packages/plugin-sdk ./packages/plugin-sdk

# Compile workspace dependencies once, before copying web sources and translations.
RUN pnpm exec vp run --fail-if-no-match --filter '@kaneo/web^...' compile

COPY i18n ./i18n
COPY apps/web/.env.production apps/web/index.html apps/web/*.json apps/web/*.config.* ./apps/web/
COPY apps/web/vite-plugins ./apps/web/vite-plugins
COPY apps/web/public ./apps/web/public
COPY apps/web/src ./apps/web/src

WORKDIR /app/apps/web

# Only public Sentry identifiers belong in image metadata.
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ENV SENTRY_ORG=$SENTRY_ORG
ENV SENTRY_PROJECT=$SENTRY_PROJECT

# Mount the optional upload token only for the build.
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN,required=false \
    if [ -f /run/secrets/SENTRY_AUTH_TOKEN ]; then export SENTRY_AUTH_TOKEN="$(cat /run/secrets/SENTRY_AUTH_TOKEN)"; fi; \
    pnpm exec vp run --ignore-depends-on compile && find dist -type f -name '*.map' -delete

FROM nginx:1.30.6-alpine AS runtime

# Only runtime storage needs write access, including for an arbitrary UID.
RUN addgroup -g 1001 appuser && \
  adduser -u 1001 -G appuser -D appuser && \
  mkdir -p /var/lib/kaneo && \
  chown appuser:root /var/lib/kaneo && \
  chmod 2775 /var/lib/kaneo

COPY --from=builder --chown=appuser:appuser /app/apps/web/dist /usr/share/nginx/html

COPY apps/web/nginx.main.conf /etc/nginx/nginx.conf
COPY --chown=appuser:appuser apps/web/nginx.conf /etc/nginx/conf.d/default.conf
RUN chown -R appuser:appuser /etc/nginx/conf.d

# env.sh keeps sorting after numbered hooks so their exports reach it.
COPY --chown=appuser:appuser apps/web/runtime-storage.sh /docker-entrypoint.d/05-kaneo-runtime-storage.sh
COPY --chown=appuser:appuser apps/web/env.sh /docker-entrypoint.d/env.sh
COPY --chown=appuser:appuser apps/web/env.awk /docker-entrypoint.d/env.awk
RUN chmod +x /docker-entrypoint.d/05-kaneo-runtime-storage.sh /docker-entrypoint.d/env.sh

ENV TMPDIR=/var/lib/kaneo/tmp
ENV NGINX_ENVSUBST_OUTPUT_DIR=/var/lib/kaneo/nginx/conf.d
USER 1001:0
EXPOSE 5173

CMD ["nginx", "-g", "daemon off;"]
