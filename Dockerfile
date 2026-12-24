FROM node:24-bookworm-slim AS app
WORKDIR /srv
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/shared/package.json packages/shared/
COPY packages/cricket-engine/package.json packages/cricket-engine/
RUN npm ci --no-audit --no-fund
COPY . .
USER node
CMD ["node","--import","tsx","apps/api/server.ts"]
FROM app AS build
USER root
RUN npm run build
FROM nginx:alpine AS web
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /srv/apps/web/dist /usr/share/nginx/html
