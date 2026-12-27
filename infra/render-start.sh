#!/bin/sh
set -eu

# Render provides PORT (usually 10000) for the public HTTP listener.
# Keep Fastify on internal 127.0.0.1:4000 so Nginx owns the public origin.
export LISTEN_PORT="${PORT:-10000}"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=192}"

# Render Nginx site config with injected port
envsubst '${LISTEN_PORT}' < /etc/nginx/render.nginx.conf.template > /etc/nginx/conf.d/default.conf

# Run idempotent schema migration and seed before serving traffic
echo "[render] Running database migration and seed..."
node --import tsx apps/api/db.ts

# Clean shutdown handler
API_PID=""
WORKER_PID=""
NGINX_PID=""
cleanup() {
  echo "[render] Shutting down..."
  [ -n "$NGINX_PID" ] && kill -TERM "$NGINX_PID" 2>/dev/null || true
  [ -n "$API_PID" ] && kill -TERM "$API_PID" 2>/dev/null || true
  [ -n "$WORKER_PID" ] && kill -TERM "$WORKER_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup TERM INT

# Start API hub on loopback port 4000
echo "[render] Starting API hub on 127.0.0.1:4000..."
PORT=4000 HOST=127.0.0.1 node --import tsx apps/api/server.ts &
API_PID=$!

# Wait for API health before starting Nginx
i=0
until node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; do
  i=$((i + 1))
  if [ "$i" -ge 60 ] || ! kill -0 "$API_PID" 2>/dev/null; then
    echo "[render] API failed to become healthy" >&2
    cleanup
    exit 1
  fi
  sleep 1
done

# Start BullMQ worker
echo "[render] Starting BullMQ worker..."
node --import tsx apps/worker/index.ts &
WORKER_PID=$!

# Start Nginx in foreground
echo "[render] Starting Nginx on port ${LISTEN_PORT}..."
nginx -g "daemon off;" &
NGINX_PID=$!

# Exit if any core process dies so Render restarts the container
while kill -0 "$API_PID" 2>/dev/null && kill -0 "$WORKER_PID" 2>/dev/null && kill -0 "$NGINX_PID" 2>/dev/null; do
  sleep 5
done

echo "[render] A process exited unexpectedly; shutting down container." >&2
cleanup
exit 1
