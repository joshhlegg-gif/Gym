#!/usr/bin/env bash
# Runs only in a fresh disposable container. No remote database or credentials.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
container="gym-nutrition-test-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --detach --name "$container" --env POSTGRES_PASSWORD=synthetic-local-only postgres:16 >/dev/null
ready=false
for attempt in {1..60}; do
  if docker logs "$container" 2>&1 | grep -q "PostgreSQL init process complete" && docker exec "$container" pg_isready -U postgres >/dev/null 2>&1; then ready=true; break; fi
  sleep 0.5
done
if [ "$ready" != true ]; then echo 'Test Postgres did not become ready.' >&2; exit 1; fi
for sql in "$repo/tests/nutrition/bootstrap.sql" "$repo/supabase/migrations/20261212143212_nutrition_diary.sql" "$repo/tests/nutrition/core-test.sql" "$repo/tests/nutrition/recipe-test.sql" "$repo/tests/nutrition/extended-test.sql" "$repo/tests/nutrition/retry-test.sql"; do
  docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 -q < "$sql" >/dev/null
done
python3 "$repo/tests/nutrition/concurrency.py" "$container"
echo 'Nutrition SQL, security, retry and concurrency suites passed.'
