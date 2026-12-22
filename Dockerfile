# Build stage
FROM node:26-slim AS builder

WORKDIR /app

COPY package*.json ./
COPY scripts ./scripts

RUN npm ci

COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Production stage: static files only, nothing is downloaded at startup
FROM caddy:2-alpine

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /app/out /srv

USER nobody

EXPOSE 7250
