#!/usr/bin/env bash
# Publish BOL CHAAL on a public HTTPS URL (zero cost, no account) by running the
# real Bun + SQLite server and tunnelling it with cloudflared.
#
#   bash scripts/serve-public.sh
#
# Options:
#   PORT=4173            local port
#   DB_PATH=./data/...   SQLite file
#   CLOUDFLARED=...      path to the cloudflared binary (default: from PATH)
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${PORT:-4173}"
export HOST=127.0.0.1
export PORT

bun run server/index.js &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT INT TERM

for _ in $(seq 1 30); do
  if curl -fsS -m 2 "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    echo "server ready on http://127.0.0.1:${PORT}"
    break
  fi
  sleep 1
done

CLOUDFLARED="${CLOUDFLARED:-cloudflared}"
"$CLOUDFLARED" tunnel --url "http://127.0.0.1:${PORT}" --no-autoupdate
