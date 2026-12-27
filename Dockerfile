FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/privy/package*.json client/privy/
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts ./
COPY client/ client/
COPY server/ server/
COPY shared/ shared/
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DATA_DIR=/data/arcade
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/dist/ dist/
COPY --from=build /app/server/ server/
COPY --from=build /app/shared/ shared/
# Link previews and app icons are drawn with the maker's own drawing code.
COPY --from=build /app/client/src/maker/ client/src/maker/
EXPOSE 8080
# A newly mounted volume belongs to root. Give the app only its own directory.
CMD ["sh", "-c", "install -d -m 700 -o node -g node \"$DATA_DIR\" && exec setpriv --reuid=node --regid=node --init-groups node server/index.ts"]
