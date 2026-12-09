#!/usr/bin/env bash
# Keeps bolchaal-ipeo.vercel.app reachable without a paid host.
#
# The live site's /api goes through a tunnel that points at the Bun server on this
# machine. This loop:
#   1. restarts the Bun server if 127.0.0.1:4173 stops answering,
#   2. opens a new tunnel if the current one stops answering,
#   3. points vercel.json at the new host, but only after that host has answered
#      /api/health, so a dead host is never published.
#
# The tunnel is an SSH reverse tunnel to localhost.run. Cloudflare quick tunnels
# were used before, but from this network they now stop routing a few minutes
# after they connect (the host answers 530 while cloudflared still looks healthy),
# and their bootstrap request also fails at random. The SSH tunnel needs no account
# and no install, and it served /api unchanged. Its host changes on every restart,
# which is why the proxy is updated automatically.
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
TUNNEL_LOG="${TUNNEL_LOG:-/tmp/bolchaal-lhr.log}"
SERVER_LOG="${SERVER_LOG:-/tmp/bolchaal-server.log}"
TUNNEL_PID_FILE="/tmp/bolchaal-lhr.pid"
TUNNEL_HOST_FILE="/tmp/bolchaal-lhr-host"
PROXY_NOTICE="/tmp/bolchaal-proxy-notice"
LOCK_FILE="/tmp/bolchaal-keepalive.pid"
AUTO_PROXY="${BOLCHAAL_AUTO_PROXY:-1}"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }

# Only one copy may run. Several copies fight over the tunnel: each one stops the
# tunnel it does not own, so tunnels opened and closed every minute and the site
# kept saying it could not reach the server.
if [ -f "$LOCK_FILE" ]; then
  other="$(cat "$LOCK_FILE" 2>/dev/null)"
  # ps takes the shell's own pid; tasklist would want a Windows pid and never match.
  if [ -n "$other" ] && ps -p "$other" >/dev/null 2>&1; then
    echo "another keepalive.sh is already running (pid $other) — this copy exits"
    exit 0
  fi
fi
echo $$ > "$LOCK_FILE"
trap 'rm -f "$LOCK_FILE"' EXIT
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
stop_tunnel() {
  local pid=""
  [ -f "$TUNNEL_PID_FILE" ] && pid="$(cat "$TUNNEL_PID_FILE" 2>/dev/null)"
  if [ -n "$pid" ]; then
    log "stopping ssh tunnel pid $pid"
    taskkill //F //PID "$pid" >/dev/null 2>&1
  fi
  # Backstop: any ssh still forwarding this tunnel. Only ssh.exe is matched, so
  # the shell that runs this script is never a target.
  powershell.exe -NoProfile -Command 'Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "ssh.exe" -and $_.CommandLine -like "*localhost.run*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }' >/dev/null 2>&1
  rm -f "$TUNNEL_PID_FILE" "$TUNNEL_HOST_FILE"
}

tunnel_host_from_log() {
  grep -oE 'https://[a-z0-9]+\.(app\.)?lhr\.life' "$TUNNEL_LOG" 2>/dev/null | head -1
}

start_tunnel() {
  local attempt host
  for attempt in 1 2 3 4 5; do
    : > "$TUNNEL_LOG"
    ( nohup ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
        -o ServerAliveInterval=20 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes \
        -R "80:127.0.0.1:$PORT" nokey@localhost.run > "$TUNNEL_LOG" 2>&1 < /dev/null &
      echo $! > "$TUNNEL_PID_FILE" )
    for _ in $(seq 1 20); do
      sleep 3
      host="$(tunnel_host_from_log)"
      if [ -n "$host" ] && healthy "$host"; then
        echo "$host" > "$TUNNEL_HOST_FILE"
        log "tunnel is up at $host (attempt $attempt)"
        return 0
      fi
    done
    log "tunnel attempt $attempt failed"
    stop_tunnel
    sleep 5
  done
  log "the tunnel could not be opened — see $TUNNEL_LOG"
  return 1
}

tunnel_url() {
  if [ -s "$TUNNEL_HOST_FILE" ]; then
    tail -1 "$TUNNEL_HOST_FILE"
    return 0
  fi
  tunnel_host_from_log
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
