#!/usr/bin/env bash
# Rebuild the local database from the real migrations + seed, then restart the
# API so its schema cache matches the new database.
set -euo pipefail
cd "$(dirname "$0")/../.."
psql -h 127.0.0.1 -p 5433 -U postgres -q -c \
  "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'target';" >/dev/null
psql -h 127.0.0.1 -p 5433 -U postgres -q -c "drop database if exists target;" -c "create database target;"

apply() {
  echo "applying $1"
  psql -h 127.0.0.1 -p 5433 -U postgres -d target -v ON_ERROR_STOP=1 -q -f "$1"
}

apply db/local/stubs.sql
for f in supabase/migrations/*.sql; do apply "$f"; done
apply db/local/stubs-auth.sql
apply supabase/seed.sql

node db/local/dev-users.mjs
bash db/local/start.sh
echo "local db rebuilt"
