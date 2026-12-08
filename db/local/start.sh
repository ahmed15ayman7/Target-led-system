#!/usr/bin/env bash
# Start local Postgres 16 and the PostgREST API that stands in for Supabase.
set -euo pipefail
cd "$(dirname "$0")/../.."
PGBIN=/tmp/pg16root/usr/lib/postgresql/16/bin
pg_isready -h 127.0.0.1 -p 5433 >/dev/null 2>&1 \
  || "$PGBIN/pg_ctl" -D /tmp/pg16data -o "-p 5433 -k /tmp -c listen_addresses=127.0.0.1" -l /tmp/pg16.log start
pkill -f "postgrest db/local/postgrest.conf" >/dev/null 2>&1 || true
pkill -f "db/local/proxy.mjs" >/dev/null 2>&1 || true
sleep 0.5
setsid --fork /tmp/postgrest db/local/postgrest.conf >/tmp/postgrest.log 2>&1
setsid --fork node db/local/proxy.mjs >/tmp/proxy.log 2>&1
for i in $(seq 1 20); do
  if curl -s -o /dev/null http://127.0.0.1:3001/; then break; fi
  sleep 0.4
done
echo "postgres :5433  postgrest :3011  proxy :3001 (/rest/v1)"
