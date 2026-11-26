FROM node:22-bookworm-slim AS build

WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run cloudbase:build

FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app
COPY cloudbase/runtime/package.json cloudbase/runtime/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /src/cloudbase/runtime/index.js ./index.js
COPY --from=build /src/cloudbase/runtime/worker.bundle.js ./worker.bundle.js

EXPOSE 3000
CMD ["node", "index.js"]
