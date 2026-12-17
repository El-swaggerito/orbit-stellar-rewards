FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY vendor/axionvera-core-2.0.0.tgz vendor/
RUN npm ci --no-audit --no-fund
COPY web/package.json web/package-lock.json web/
RUN npm ci --prefix web --no-audit --no-fund
COPY src/ src/
COPY catalog.json rewards.config.json tsconfig.json ./
COPY web/ web/
RUN npm run build && node web/hosted.mjs build
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund && \
    npm prune --prefix web --omit=dev --ignore-scripts --no-audit --no-fund && rm -rf web/.next-shop/cache

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=10000 ASSISTANT_PROVIDER=mock STELLAR_NETWORK=testnet
COPY --from=build /app/package.json /app/catalog.json /app/rewards.config.json ./
COPY --from=build /app/dist/src/ dist/src/
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/web/package.json /app/web/next.config.mjs /app/web/hosted.mjs web/
COPY --from=build /app/web/node_modules/ web/node_modules/
COPY --from=build --chown=node:node /app/web/.next-shop/ web/.next-shop/
USER node
EXPOSE 10000
CMD ["node","web/hosted.mjs"]
