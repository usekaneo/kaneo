FROM --platform=$BUILDPLATFORM node:24.22.2-alpine AS builder

RUN apk add --no-cache python3 make g++ && \
  corepack enable

WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml vite.config.ts ./
COPY patches ./patches
COPY packages/typescript-config/package.json ./packages/typescript-config/
COPY packages/email/package.json ./packages/email/
COPY packages/libs/package.json ./packages/libs/
COPY packages/calendar/package.json ./packages/calendar/
COPY packages/permissions/package.json ./packages/permissions/
COPY packages/importers/package.json ./packages/importers/
COPY packages/mcp/package.json ./packages/mcp/
COPY packages/plugin-sdk/package.json ./packages/plugin-sdk/
COPY packages/plugin-sdk/bin ./packages/plugin-sdk/bin
COPY packages/plugin-loader/package.json ./packages/plugin-loader/
COPY packages/cli/package.json ./packages/cli/
COPY plugins/gantt/package.json ./plugins/gantt/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --frozen-lockfile

COPY packages/typescript-config ./packages/typescript-config
COPY packages/email ./packages/email
COPY packages/calendar ./packages/calendar
COPY packages/permissions ./packages/permissions
COPY packages/importers ./packages/importers
COPY packages/mcp ./packages/mcp
COPY packages/plugin-sdk ./packages/plugin-sdk
COPY packages/plugin-loader ./packages/plugin-loader
COPY packages/cli ./packages/cli
COPY plugins/gantt ./plugins/gantt

# Compile API dependencies with the CLI so app and translation edits can reuse them.
RUN pnpm exec vp run --fail-if-no-match --filter '@kaneo/api^...' --filter @kaneo/cli compile

COPY i18n ./i18n
COPY apps/api/tsconfig.json apps/api/vite.config.ts ./apps/api/
COPY apps/api/src ./apps/api/src
RUN pnpm exec vp run --fail-if-no-match --filter @kaneo/api --ignore-depends-on compile

COPY apps/api/drizzle ./apps/api/drizzle

# Build production dependencies natively. This requires portable JS dependencies.
FROM --platform=$BUILDPLATFORM node:24.22.2-alpine AS prod-deps

RUN corepack enable

WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml vite.config.ts ./
COPY patches ./patches
COPY packages/typescript-config/package.json ./packages/typescript-config/
COPY packages/libs/package.json ./packages/libs/
COPY packages/email/package.json ./packages/email/
COPY packages/calendar/package.json ./packages/calendar/
COPY packages/permissions/package.json ./packages/permissions/
COPY packages/importers/package.json ./packages/importers/
COPY packages/mcp/package.json ./packages/mcp/
COPY packages/plugin-sdk/package.json ./packages/plugin-sdk/
COPY packages/plugin-loader/package.json ./packages/plugin-loader/
COPY plugins/gantt/package.json ./plugins/gantt/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --prod --frozen-lockfile --no-optional --ignore-scripts

FROM node:24.22.2-alpine AS runtime

RUN addgroup -g 1001 appuser && \
  adduser -u 1001 -G appuser -D appuser && \
  mkdir -p /app/apps/api/data && \
  chown -R appuser:appuser /app

WORKDIR /app
ENV NODE_ENV=production

COPY --from=prod-deps --chown=appuser:appuser /app ./

COPY --from=builder --chown=appuser:appuser /app/packages/email/dist ./packages/email/dist
COPY --from=builder --chown=appuser:appuser /app/packages/calendar/dist ./packages/calendar/dist
COPY --from=builder --chown=appuser:appuser /app/packages/permissions/dist ./packages/permissions/dist
COPY --from=builder --chown=appuser:appuser /app/packages/importers/dist ./packages/importers/dist
COPY --from=builder --chown=appuser:appuser /app/packages/mcp/dist ./packages/mcp/dist
COPY --from=builder --chown=appuser:appuser /app/packages/plugin-sdk/dist ./packages/plugin-sdk/dist
COPY --from=builder --chown=appuser:appuser /app/plugins/gantt/dist ./plugins/gantt/dist
COPY --from=builder --chown=appuser:appuser /app/packages/plugin-loader/dist ./packages/plugin-loader/dist
COPY --from=builder --chown=appuser:appuser /app/packages/cli/dist ./packages/cli/dist
COPY --from=builder --chown=appuser:appuser /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=appuser:appuser /app/apps/api/drizzle ./apps/api/drizzle

RUN --mount=type=bind,source=apps/api/scripts/check-runtime.mjs,target=/app/apps/api/scripts/check-runtime.mjs \
  node apps/api/scripts/check-runtime.mjs

COPY --chown=appuser:appuser deploy/kaneo-cli.sh /usr/local/bin/kaneo
RUN chmod +x /usr/local/bin/kaneo

USER appuser
WORKDIR /app/apps/api
EXPOSE 1337

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -Y off --no-verbose --tries=1 --spider http://127.0.0.1:1337/api/health || exit 1

CMD ["node", "--enable-source-maps", "dist/index.js"]
