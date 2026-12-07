FROM oven/bun:1

WORKDIR /app

COPY package.json ./
COPY server ./server
COPY public ./public
COPY scripts ./scripts

ENV HOST=0.0.0.0 \
    PORT=4173 \
    DB_PATH=/data/bolchaal.db

RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||4173)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["bun", "run", "server/index.js"]
