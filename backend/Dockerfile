# syntax=docker/dockerfile:1
# GeoAttend API image (Node.js 24 + Express + Prisma 7)

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runtime
ARG GIT_SHA=unknown
ARG PRISMA_VERSION=7.10.1
ENV NODE_ENV=production \
    PORT=4000 \
    GIT_SHA=${GIT_SHA}
WORKDIR /app
COPY package.json package-lock.json ./
# Production dependencies plus the Prisma CLI, which runs `migrate deploy` when the container starts.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
RUN npm ci --omit=dev && npm install --no-save prisma@${PRISMA_VERSION} && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY prisma ./prisma
COPY prisma.config.ts ./
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh && chown -R node:node /app
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/server.js"]
