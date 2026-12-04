#!/usr/bin/env bash
# Development server against the Postgres container of docker-compose.yml.
#
#   scripts/dev.sh             # http://localhost:3001
#   PORT=3000 scripts/dev.sh   # other port (3000 is taken while the Docker app runs)
#
# Starts the `db` service with its port published on 127.0.0.1:5432
# (docker-compose.dev.yml), applies pending migrations and runs `next dev`.
# Reads POSTGRES_PASSWORD from .env; Next.js loads the rest of .env itself.
# Ctrl+C stops the dev server; the database container keeps running.
set -euo pipefail

cd "$(dirname "$0")/.."

PORT="${PORT:-3001}"

if [[ ! -f .env ]]; then
  echo ".env is missing – copy .env.example to .env and fill it in." >&2
  exit 1
fi

password="$(sed -n 's/^POSTGRES_PASSWORD=//p' .env | tail -n 1)"
password="${password%\"}" && password="${password#\"}"
password="${password%\'}" && password="${password#\'}"
if [[ -z "$password" ]]; then
  echo "POSTGRES_PASSWORD is not set in .env." >&2
  exit 1
fi

echo "▸ Starting database (localhost:5432) …"
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --wait db

encoded="$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$password")"
export DATABASE_URL="postgres://putzplan:${encoded}@localhost:5432/putzplan"
export AUTH_URL="http://localhost:${PORT}"

echo "▸ Applying migrations …"
node scripts/migrate.mjs

echo "▸ Dev server on http://localhost:${PORT}"
exec npx next dev -p "$PORT"
