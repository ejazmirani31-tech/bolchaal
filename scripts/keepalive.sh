#!/usr/bin/env bash
# Keeps bolchaal-ipeo.vercel.app reachable without a paid host.
#
# The live site's /api goes through a Cloudflare quick tunnel that points at the
# Bun server on this machine. Quick tunnels die on their own (sleep, Wi-Fi drop,
# Cloudflare recycling the host) and each restart gets a new hostname, which is
# why the site suddenly says "Cannot reach the server". This loop:
#   1. restarts the Bun server if 127.0.0.1:4173 stops answering,
#   2. opens a new quick tunnel if the current one stops answering,
#   3. points vercel.json at the new host, but only after that host has answered
#      /api/health, so a dead host is never published.
#
# cloudflared's own quick-tunnel request is unreliable here: it gives up after
# about five seconds and Cloudflare's API often needs about that long, so it
# fails at random. The credential is therefore fetched with curl, which waits as
# long as needed, and cloudflared only has to connect with it.
#
#   bash scripts/keepalive.sh            # check every 60 seconds
#   bash scripts/keepalive.sh 120        # check every 2 minutes
#
# Set BOLCHAAL_AUTO_PROXY=0 to announce a new host instead of repointing it.
set -uo pipefail
cd "$(dirname "$0")/.."

INTERVAL="${1:-60}"
# Not $PORT: some shells and runners export PORT=0, which would make every check
# below talk to a nonexistent port.
PORT="${BC_PORT:-4173}"
CLOUDFLARED="${CLOUDFLARED:-/c/Users/Ejaz Mirani/AppData/Local/Temp/cloudflared.exe}"
TUNNEL_LOG="${TUNNEL_LOG:-/tmp/bolchaal-quicktunnel.log}"
SERVER_LOG="${SERVER_LOG:-/tmp/bolchaal-server.log}"
TUNNEL_PID_FILE="/tmp/bolchaal-quick.pid"
# The host of the tunnel this script started. cloudflared does not print it when
# it is given a credential, so it is remembered here.
TUNNEL_HOST_FILE="/tmp/bolchaal-quick-host"
CREDS_FILE="/tmp/bolchaal-quick-creds.json"
CONFIG_FILE="/tmp/bolchaal-quick-config.yml"
PROXY_NOTICE="/tmp/bolchaal-proxy-notice"
AUTO_PROXY="${BOLCHAAL_AUTO_PROXY:-1}"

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
# cloudflared.exe is a Windows binary: it cannot open a /tmp path, so the config
# and the credential file are named with the Windows form of that folder.
win_tmp() {
  local p; p="$(cygpath -w /tmp 2>/dev/null | tr '\\' '/')"
  echo "${p:-/tmp}"
}

tunnel_pids() {
  tasklist //FI "IMAGENAME eq cloudflared.exe" //FO CSV //NH 2>/dev/null \
    | awk -F'","' '{print $2}' | tr -d '"' | grep -E '^[0-9]+$' || true
}

stop_tunnel() {
  local pids; pids="$(tunnel_pids)"
  [ -n "$pids" ] && log "stopping cloudflared $pids" && echo "$pids" | xargs -r -n1 taskkill //F //PID >/dev/null 2>&1
  rm -f "$TUNNEL_PID_FILE" "$TUNNEL_HOST_FILE"
}

start_tunnel() {
  [ -x "$CLOUDFLARED" ] || { log "cloudflared not found at $CLOUDFLARED"; return 1; }
  local attempt resp host id secret acct tmp
  tmp="$(win_tmp)"
  for attempt in 1 2 3 4 5; do
    # -4: IPv6 does not work on this network and the API is slow to answer over it.
    resp="$(curl -4 -s -m 60 -X POST https://api.trycloudflare.com/tunnel)"
    if ! printf '%s' "$resp" | grep -q '"hostname"'; then
      log "quick-tunnel API gave no host (attempt $attempt)"
      sleep 5
      continue
    fi
    read -r host id secret acct < <(printf '%s' "$resp" | bun -e '
      let s = "";
      for await (const c of Bun.stdin.stream()) s += new TextDecoder().decode(c);
      const r = JSON.parse(s).result;
      console.log(r.hostname, r.id, r.secret, r.account_tag);
    ')
    [ -n "${host:-}" ] && [ -n "${id:-}" ] || { log "could not read the quick-tunnel credential"; sleep 5; continue; }

    printf '{"AccountTag":"%s","TunnelSecret":"%s","TunnelID":"%s"}\n' "$acct" "$secret" "$id" > "$CREDS_FILE"
    cat > "$CONFIG_FILE" <<YAML
tunnel: $id
credentials-file: $tmp/$(basename "$CREDS_FILE")
no-autoupdate: true
ingress:
  - hostname: $host
    service: http://127.0.0.1:$PORT
  - service: http_status:404
YAML
    : > "$TUNNEL_LOG"
    ( "$CLOUDFLARED" tunnel --config "$tmp/$(basename "$CONFIG_FILE")" run "$id" > "$TUNNEL_LOG" 2>&1 & echo $! > "$TUNNEL_PID_FILE" )
    for _ in $(seq 1 30); do
      if healthy "https://$host"; then
        echo "https://$host" > "$TUNNEL_HOST_FILE"
        log "tunnel is up at https://$host (attempt $attempt)"
        return 0
      fi
      sleep 2
    done
    log "tunnel attempt $attempt did not answer — trying again"
    stop_tunnel
    sleep 3
  done
  log "the tunnel could not be opened — see $TUNNEL_LOG"
  return 1
}

tunnel_url() {
  if [ -s "$TUNNEL_HOST_FILE" ]; then
    tail -1 "$TUNNEL_HOST_FILE"
    return 0
  fi
  grep -o "https://[a-z0-9-]*\.trycloudflare\.com" "$TUNNEL_LOG" 2>/dev/null \
    | grep -v '^https://api\.trycloudflare\.com$' \
    | tail -1
}

# The host the committed Vercel proxy points at (read-only). Any host shape counts,
# because the proxy has pointed at hosts that are not trycloudflare ones.
proxy_host() {
  sed -n 's|.*"destination": *"https://\([^"/]*\)/api.*|https://\1|p' vercel.json 2>/dev/null | head -1
}

# Points the live proxy at a new tunnel host. Only ever called with a host that
# has just answered /api/health twice, because publishing an unverified host once
# took the whole site down.
apply_proxy() {
  local url="$1" current
  current="$(proxy_host)"
  [ "$current" = "$url" ] && { rm -f "$PROXY_NOTICE"; return 0; }

  if [ "$AUTO_PROXY" != "1" ]; then
    [ -f "$PROXY_NOTICE" ] && [ "$(cat "$PROXY_NOTICE" 2>/dev/null)" = "$url" ] && return 0
    echo "$url" > "$PROXY_NOTICE"
    log "=========================================================="
    log "ACTION NEEDED: vercel.json still points at ${current:-nothing}"
    log "ACTION NEEDED: the live tunnel is now  $url"
    log "ACTION NEEDED: run: bash scripts/point-vercel.sh $url"
    log "=========================================================="
    return 0
  fi

  healthy "$url" || { log "not repointing yet: $url stopped answering"; return 1; }
  sleep 3
  healthy "$url" || { log "not repointing yet: $url stopped answering"; return 1; }
  log "repointing the live proxy: ${current:-nothing} -> $url"
  if bash scripts/point-vercel.sh "$url" >>/tmp/bolchaal-proxy-apply.log 2>&1; then
    log "proxy repointed to $url (Vercel redeploys in about a minute)"
    rm -f "$PROXY_NOTICE"
  else
    log "repoint failed — see /tmp/bolchaal-proxy-apply.log"
    return 1
  fi
}

# --- loop -------------------------------------------------------------------
log "keeping BOL CHAAL alive every ${INTERVAL}s (auto-proxy: $AUTO_PROXY)"
while true; do
  ensure_server || true
  URL="$(tunnel_url)"
  if [ -z "$URL" ] || ! healthy "$URL"; then
    log "tunnel is not answering — opening a new one"
    stop_tunnel
    start_tunnel || true
    URL="$(tunnel_url)"
  fi
  # Only publish a host that actually answers, otherwise a half-open tunnel gets
  # announced as the API address.
  if [ -n "$URL" ] && healthy "$URL"; then
    apply_proxy "$URL" || true
  elif [ -n "$URL" ]; then
    log "not using $URL: it is not answering"
  fi
  sleep "$INTERVAL"
done
