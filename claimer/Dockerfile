# Daily o1 creator-fee claim + 50/50 split (treasury 0x19aa…ba58 / payout agent 0x8462…ec23). Keys come from host variables only.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY lib-o1.mjs lib-claimed.mjs claim-split.mjs scheduler.mjs offschedule.mjs ./
ENV NODE_ENV=production
CMD ["node", "scheduler.mjs"]
