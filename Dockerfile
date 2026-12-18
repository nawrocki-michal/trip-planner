# MCP server (Fly.io). Node runs TypeScript directly (type stripping); widgets are built in.
FROM node:24-slim AS base
RUN corepack enable && corepack prepare pnpm@12.15.0 --activate || npm i -g pnpm@12.15.0
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm --filter @trip-planner/widgets build \
  && pnpm install --frozen-lockfile --prod --filter @trip-planner/mcp-server...

FROM base
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787
COPY --from=build /app /app
EXPOSE 8787
USER node
CMD ["node", "apps/mcp-server/src/main.ts"]
