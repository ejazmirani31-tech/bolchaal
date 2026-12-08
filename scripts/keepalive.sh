#!/usr/bin/env bash
# Keeps bolchaal-ipeo.vercel.app reachable without a paid host.
#
# The live site's /api goes through a Cloudflare quick tunnel that points at the
# Bun server on this machine. Quick tunnels die on their own (sleep, Wi-Fi drop,
# Cloudflare recycling the host) and each restart gets a new hostname, which is
# why the site suddenly says "Cannot reach the server". This loop:
#   1. restarts the Bun server if 127.0.0.1:4173 stops answering,
#   2. restarts cloudflared if the tunnel stops answering,
#   3. repoints vercel.json (and pushes it) when the tunnel hostname changed.
#
#   bash scripts/keepalive.sh            # check every 60 seconds
#   bash scripts/keepalive.sh 120        # check every 2 minutes
set -uo pipefail
cd "$(dirname "$0")/.."

INTERVAL="${1:-60}"
# Not $PORT: some shells and runners export PORT=0, which would make every check
# below talk to a nonexistent port.
PORT="${BC_PORT:-4173}"
CLOUDFLARED="${CLOUDFLARED:-/c/Users/Ejaz Mirani/AppData/Local/Temp/cloudflared.exe}"
TUNNEL_LOG="${TUNNEL_LOG:-/tmp/bolchaal-tunnel.log}"
SERVER_LOG="${SERVER_LOG:-/tmp/bolchaal-server.log}"
TUNNEL_PID_FILE="/tmp/bolchaal-tunnel.pid"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }
healthy() { curl -fsS -o /dev/null --max-time 10 "$1/api/health" 2>/dev/null; }

# --- the app server ---------------------------------------------------------
# Local address column only, so a listening port is never confused with a peer.
server_pid() {
  netstat -ano 2>/dev/null | awk -v p=":$PORT" '$0 ~ /LISTENING/ && $2 ~ p"$" {print $NF; exit}'
}

ensure_server() {
  if healthy "http://127.0.0.1:$PORT"; then return 0; fi
  local pid; pid="$(server_pid)"
  if [ -n "$pid" ]; then
    # Something already owns the port. Never kill a process this script did not
    # start: just report it, so a stuck server is a human decision.
    log "port $PORT is held by pid $pid but is not answering /api/health — leaving it alone"
    return 1
  fi
  log "server is down — starting it"
  ( HOST=127.0.0.1 PORT="$PORT" nohup bun run server/index.js > "$SERVER_LOG" 2>&1 < /dev/null & )
  for _ in $(seq 1 20); do
    healthy "http://127.0.0.1:$PORT" && { log "server is up"; return 0; }
    sleep 1
  done
  log "server did not come back — see $SERVER_LOG"
  return 1
}

# --- the tunnel -------------------------------------------------------------
# cloudflared logs also mention https://api.trycloudflare.com, which is the control
# API, not a tunnel. Reading that one and pushing it to vercel.json takes the whole
# site down, so only the quick-tunnel hostname shape counts.
tunnel_url() {
  grep -o "https://[a-z0-9-]*\.trycloudflare\.com" "$TUNNEL_LOG" 2>/dev/null \
    | grep -v '^https://api\.trycloudflare\.com$' \
    | tail -1
}

tunnel_pids() {
  tasklist //FI "IMAGENAME eq cloudflared.exe" //FO CSV //NH 2>/dev/null \
    | awk -F'","' '{print $2}' | tr -d '"' | grep -E '^[0-9]+$' || true
}

stop_tunnel() {
  local pids; pids="$(tunnel_pids)"
  [ -n "$pids" ] && log "stopping cloudflared $pids" && echo "$pids" | xargs -r -n1 taskkill //F //PID >/dev/null 2>&1
  rm -f "$TUNNEL_PID_FILE"
}

start_tunnel() {
  [ -x "$CLOUDFLARED" ] || { log "cloudflared not found at $CLOUDFLARED"; return 1; }
  local attempt url
  # Cloudflare's quick-tunnel API times out now and then, so a single failed
  # attempt is not a reason to give up.
  for attempt in 1 2 3 4 5; do
    : > "$TUNNEL_LOG"
    ( "$CLOUDFLARED" tunnel --url "http://127.0.0.1:$PORT" --no-autoupdate > "$TUNNEL_LOG" 2>&1 & echo $! > "$TUNNEL_PID_FILE" )
    for _ in $(seq 1 45); do
      url="$(tunnel_url)"
      if [ -n "$url" ] && healthy "$url"; then
        log "tunnel is up at $url (attempt $attempt)"
        echo "$url" > /tmp/bolchaal-tunnel-url
        return 0
      fi
      sleep 2
    done
    log "tunnel attempt $attempt failed"
    stop_tunnel
    sleep 5
  done
  log "the tunnel could not be opened — see $TUNNEL_LOG"
  return 1
}

# Points the Vercel proxy at the current tunnel host (a no-op when unchanged).
point_vercel() {
  local url="$1" current
  current="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' vercel.json 2>/dev/null | head -1)"
  [ "$current" = "$url" ] && return 0
  log "repointing the Vercel proxy: ${current:-none} -> $url"
  bash scripts/point-vercel.sh "$url" >/tmp/bolchaal-point.log 2>&1 \
    && log "proxy repointed and pushed (Vercel needs ~40s to redeploy)" \
    || log "repoint failed — see /tmp/bolchaal-point.log"
}

# --- loop -------------------------------------------------------------------
log "keeping BOL CHAAL alive every ${INTERVAL}s"
while true; do
  ensure_server || true
  URL="$(tunnel_url)"
  if [ -z "$URL" ] || ! healthy "$URL"; then
    log "tunnel is not answering — restarting it"
    stop_tunnel
    start_tunnel || true
    URL="$(tunnel_url)"
  fi
  # Only repoint the site at a host that actually answers, otherwise a half-open
  # tunnel or a log line gets published as the API address.
  if [ -n "$URL" ] && healthy "$URL"; then
    point_vercel "$URL"
  elif [ -n "$URL" ]; then
    log "leaving vercel.json alone: $URL is not answering"
  fi
  sleep "$INTERVAL"
done
