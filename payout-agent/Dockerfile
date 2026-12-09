# Always-on payout agent. State (SQLite ledger, denylist) lives on a mounted volume at /data.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY lib ./lib
COPY worker.mjs denylist.mjs refill.mjs ./
ENV STATE_DIR=/data NODE_ENV=production
# runs as root: Railway volumes mount root-owned at /data
# dry run unless the host sets SEND_ENABLED=true AND the start command adds --send
# live (--send) only when the host sets SEND_ENABLED=true; the worker re-checks the env too
CMD ["sh", "-c", "if [ \"$SEND_ENABLED\" = \"true\" ]; then exec node --disable-warning=ExperimentalWarning worker.mjs --send; else exec node --disable-warning=ExperimentalWarning worker.mjs; fi"]
