# syntax=docker/dockerfile:1
# GeoAttend web console: Vite build served as static files by Caddy.

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile.web /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 80
