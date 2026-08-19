#!/usr/bin/env bash
#
# dev-tunnel.sh — one command to expose the local Gateway to Vapi.
#
# Starts a cloudflared quick tunnel to the Gateway, grabs the public URL, and
# re-points the Vapi assistant's tool server URLs at it — so you never run
# create-assistant by hand again. Leave it running while you test; Ctrl+C stops
# the tunnel.
#
#   bash scripts/dev-tunnel.sh
#
# Prereqs: `pnpm dev` running (Gateway on :8787), cloudflared installed
# (brew install cloudflared), and a real assistantId in
# apps/gateway/registry/onboarding.json.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/.env"
REGISTRY="$ROOT/apps/gateway/registry/onboarding.json"
PORT="${PORT:-8787}"

command -v cloudflared >/dev/null 2>&1 || { echo "✗ cloudflared not found — install with: brew install cloudflared"; exit 1; }
[ -f "$ENV_FILE" ] || { echo "✗ no .env at $ENV_FILE"; exit 1; }

# Read a KEY=value from .env (ignores comments/whitespace).
getenv() { grep -E "^$1=" "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '\r' | xargs; }

VAPI_PRIVATE_KEY="$(getenv VAPI_PRIVATE_KEY)"
VAPI_TOOL_SECRET="$(getenv VAPI_TOOL_SECRET)"
ASSISTANT_ID="$(node -e "process.stdout.write(require('$REGISTRY').assistantId || '')" 2>/dev/null || true)"

[ -n "$VAPI_PRIVATE_KEY" ] || { echo "✗ VAPI_PRIVATE_KEY missing in .env"; exit 1; }
[ -n "$VAPI_TOOL_SECRET" ] || { echo "✗ VAPI_TOOL_SECRET missing in .env"; exit 1; }
[ -n "$ASSISTANT_ID" ] && [ "$ASSISTANT_ID" != "REPLACE_WITH_VAPI_ASSISTANT_ID" ] \
  || { echo "✗ set a real \"assistantId\" in $REGISTRY first"; exit 1; }

# Nudge if the Gateway isn't up (the tunnel would forward to nothing).
if ! curl -sf "http://localhost:$PORT/healthz" >/dev/null 2>&1; then
  echo "⚠ Gateway not responding on :$PORT — start it with 'pnpm dev' first. Opening the tunnel anyway."
fi

LOG="$(mktemp)"
cleanup() { echo; echo "▶ stopping tunnel"; kill "${CF_PID:-}" 2>/dev/null || true; rm -f "$LOG"; }
trap cleanup EXIT INT TERM

echo "▶ starting cloudflared → http://localhost:$PORT"
cloudflared tunnel --url "http://localhost:$PORT" >"$LOG" 2>&1 &
CF_PID=$!

# Wait (up to ~30s) for the trycloudflare URL to appear in the log.
URL=""
for _ in $(seq 1 30); do
  URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | head -n1 || true)"
  [ -n "$URL" ] && break
  sleep 1
done
[ -n "$URL" ] || { echo "✗ timed out waiting for a tunnel URL. cloudflared output:"; cat "$LOG"; exit 1; }
echo "▶ tunnel URL: $URL"

echo "▶ pointing assistant $ASSISTANT_ID at the tunnel…"
VAPI_PRIVATE_KEY="$VAPI_PRIVATE_KEY" \
VAPI_TOOL_SECRET="$VAPI_TOOL_SECRET" \
GATEWAY_PUBLIC_URL="$URL" \
VAPI_ASSISTANT_ID="$ASSISTANT_ID" \
node "$ROOT/apps/gateway/vapi/create-assistant.mjs"

cat <<EOF

✓ Live. Tunnel + assistant are wired.
  Demo:    http://localhost:5173
  Gateway: http://localhost:$PORT   (tunnel: $URL)
  Leave this window open while you test. Ctrl+C stops the tunnel.

EOF

# Keep the tunnel in the foreground and stream its request log
# (you'll see POST /v1/tools/... lines when the agent calls a tool).
tail -f "$LOG"
