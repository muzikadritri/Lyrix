# Lyrix sync server — build from the repository root:
#   docker build -f server/Dockerfile -t lyrix-sync .
#   docker run -p 8787:8787 -v lyrix-data:/data lyrix-sync
FROM node:22-alpine AS build
WORKDIR /build
# Only the compiler is needed; the server has zero runtime dependencies.
RUN npm install --no-audit --no-fund --no-save typescript@~6.0.3 @types/node@^22.13.0
COPY tsconfig.base.json ./tsconfig.base.json
COPY server/tsconfig.json ./server/tsconfig.json
COPY server/src ./server/src
RUN npx tsc -p server/tsconfig.json

FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=8787 \
    LYRIX_DATA_DIR=/data
WORKDIR /app
COPY --from=build /build/server/dist ./dist
COPY server/package.json ./
RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
