#!/usr/bin/env bash
# Point bolchaal-ipeo.vercel.app's /api proxy at a running BOL CHAAL server and push,
# which redeploys the Vercel site with the new destination.
#
#   bash scripts/point-vercel.sh https://your-tunnel-host.trycloudflare.com
set -euo pipefail
cd "$(dirname "$0")/.."

URL="${1:-}"
if [ -z "$URL" ]; then
  echo "usage: bash scripts/point-vercel.sh https://your-server-or-tunnel-host"
  exit 1
fi

HOST="${URL#http://}"
HOST="${HOST#https://}"
HOST="${HOST%/}"

[ -f vercel.json ] || { echo "vercel.json not found" >&2; exit 1; }

bun -e '
const fs = require("node:fs");
const host = process.argv[1];
const cfg = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
cfg.rewrites = [{ source: "/api/:path*", destination: `https://${host}/api/:path*` }];
fs.writeFileSync("vercel.json", JSON.stringify(cfg, null, 2) + "\n");
' "$HOST"

git add vercel.json
if git diff --cached --quiet; then
  echo "vercel.json already points at $HOST"
else
  git commit -m "Point the Vercel API proxy at $HOST"
  git push origin HEAD
fi
