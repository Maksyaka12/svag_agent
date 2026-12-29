# svag-live (22.12.2026): live launchpad numbers for svagbot.com. Read-only, no wallet keys. State on /data.
FROM node:24-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY lib ./lib
COPY server.mjs ./
ENV STATE_DIR=/data NODE_ENV=production
CMD ["node", "server.mjs"]
