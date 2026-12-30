#!/usr/bin/env bash
# Run only against a new, disposable local cluster. No project .env or running database is used.
set -euo pipefail
front="$(cd "$(dirname "$0")/.." && pwd)"
backend="$(cd "$front/../Backend" && pwd)"
export PATH="$backend/.venv/bin:$(pg_config --bindir):$PATH"
for tool in redis-server redis-cli initdb pg_ctl alembic uvicorn; do command -v "$tool" >/dev/null || { echo "Missing $tool"; exit 1; }; done
temp="$(mktemp -d /tmp/slotlock-ui.XXXXXXXX)"
cd "$temp"
cleanup(){
 for pid in ${web:-} ${service:-} ${redis:-}; do kill "$pid" 2>/dev/null || true; wait "$pid" || true; done
 if [[ -f "$temp/pg/postmaster.pid" ]]; then pg_ctl -D "$temp/pg" -m immediate -w stop; fi
 rm -rf -- "$temp"
}
trap cleanup EXIT
initdb -D pg -U slotlock -A trust --no-locale --encoding=UTF8 >/dev/null
pg_ctl -D pg -o "-c listen_addresses='' -k $temp" -l "$temp/log" -w start
redis-server --port 0 --unixsocket "$temp/redis.sock" --unixsocketperm 700 --save '' --appendonly no >redis.log 2>&1 &
redis=$!
api=http://127.0.0.1:5810
site=http://127.0.0.1:5188
run_backend(){
 exec env -i PATH="$PATH" HOME="$temp" PYTHONPATH="$backend/src" \
 DATABASE_URI="postgresql+psycopg://slotlock@/postgres?host=$temp" REDIS_URL="unix://$temp/redis.sock" \
 ACCESS_TOKEN_SECRET="$(python -c 'import secrets;print(secrets.token_hex(32))')" REFRESH_TOKEN_SECRET="$(python -c 'import secrets;print(secrets.token_hex(32))')" \
 ACCESS_TOKEN_EXPIRE_MINUTES=15 REFRESH_TOKEN_EXPIRE_DAYS=30 SINGLE_DEVICE_LOGIN=false COOKIE_SECURE=false AUTH_REQUESTS_PER_MINUTE=1000 CORS_ORIGINS="$site" \
 "$@"
}
(run_backend alembic -c "$backend/alembic.ini" upgrade head)
# exec keeps the uvicorn PID under the cleanup trap.
(run_backend uvicorn app.main:app --port 5810 --workers 2 --no-access-log) &
service=$!
cd "$front"
VITE_API_MODE=real VITE_API_URL="$api" node_modules/.bin/vite --host 127.0.0.1 --port 5188 --strictPort &
web=$!
for i in {1..60}; do
 if curl -fs --max-time 1 "$api/readyz" >/dev/null && curl -fs --max-time 1 "$site" >/dev/null; then break; fi
 sleep .25
done
kill -0 "$service" "$web" "$redis"
APP_URL="$site" RACE_API="$api" RACE_SOCKET="$temp/redis.sock" node_modules/.bin/playwright test e2e/race.spec.ts "$@"
