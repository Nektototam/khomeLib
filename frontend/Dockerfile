# syntax=docker/dockerfile:1.7
FROM node:26.13.0-bookworm-slim AS build

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Browser URLs use relative /api/v1 (proxied by Caddy); server-side Next.js uses
# internal API_BASE_URL at runtime to reach the backend service directly.
ARG NEXT_PUBLIC_API_BASE_URL=/api/v1
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL

RUN npm run build && npm prune --omit=dev

FROM node:26.13.0-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    KHOMELIB_FRONTEND_LOG_DIR=/tmp/khomelib-frontend-logs \
    API_BASE_URL=http://backend:8000/api/v1 \
    NEXT_PUBLIC_API_BASE_URL=/api/v1

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/next.config.mjs ./

ARG KHOMELIB_BUILD_ID=
ENV KHOMELIB_BUILD_ID=$KHOMELIB_BUILD_ID

RUN chown -R node:node /app

USER node

EXPOSE 3000

CMD ["node", "./scripts/run-next-with-logging.mjs", "start", "--hostname", "0.0.0.0", "--port", "3000"]
