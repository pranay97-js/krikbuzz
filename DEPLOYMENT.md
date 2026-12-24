# Deployment
Create .env with npm run setup. Keep the generated hex database password URL-safe. Set ORIGIN to the exact public HTTPS origin for production or http://localhost:5173 locally. Supply secrets through the host secret store. Use a persistent Linux Docker host with enough memory for the Vite build.

```sh
docker compose -f docker-compose.yml -f compose.app.yml config -q
docker compose -f docker-compose.yml -f compose.app.yml up -d --build
docker compose -f docker-compose.yml -f compose.app.yml ps
```

The base file starts PostgreSQL and Redis with named volumes. The overlay runs migrations once, two API replicas, one worker and nginx on loopback port 5173. Stop a local Vite process first. The overlay overrides the native database addresses with Compose service names. Use an external TLS terminator with a trusted certificate in front of nginx. Preserve Host, Origin and HTTP/1.1 WebSocket upgrade headers. Allow at least 75 seconds idle time. Keep database and Redis ports private. Review infra/nginx.conf for CSP and SPA fallback.

Check GET /api/health, then /api/matches twice to confirm progress. Connect to wss://YOUR_HOST/ws?matchId=demo&since=0. Check worker progress via commentary and /api/matches/demo/ops. Health is process liveness only. Back up PostgreSQL and verify restore procedures before upgrades. Drain one replica at a time, refresh nginx upstream resolution after replacement and use backward-compatible migrations. Roll back images while retaining volumes. Run remote load tests only with owner approval and synchronized clocks. Do not use development test fixtures on production.
