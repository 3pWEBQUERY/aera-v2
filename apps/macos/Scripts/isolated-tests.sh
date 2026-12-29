#!/bin/bash
# Run only against throwaway instances. The API test harness flushes a Redis test DB.
set -euo pipefail
cd "$(dirname "$0")/../.."
redis="${REDIS_SERVER:-$(command -v redis-server || command -v valkey-server || true)}"
[[ -x "$redis" ]] || { echo "Set REDIS_SERVER to a redis-server or valkey-server executable." >&2;exit 1; }
for cmd in pg_ctl initdb node pnpm; do command -v "$cmd" >/dev/null;done
# A stale generated client can turn valid requests into misleading HTTP 500 errors.
node <<'NODE'
const {readFileSync, existsSync} = require('node:fs');
const db = '../packages/db/';
const file = db + 'generated/internal/class.ts';
const inline = existsSync(file) && /"inlineSchema": (".*")/.exec(readFileSync(file, 'utf8'));
if (!existsSync(db + 'generated/client.ts') ||
    (inline && JSON.parse(inline[1]).trim() !== readFileSync(db + 'prisma/schema.prisma', 'utf8').trim())) {
  console.error('Generate the current database client first: pnpm --filter @aera/db generate');
  process.exit(1);
}
NODE
umask 077
temp=$(mktemp -d /tmp/ovateo-check.XXXXXXXX)
cleanup() {
    if [[ -n "${redis_pid:-}" ]]; then
        kill -TERM "$redis_pid" 2>/dev/null || true
        wait "$redis_pid" 2>/dev/null || true
    fi
    if [[ -e "$temp/pg/postmaster.pid" ]]; then
        pg_ctl -D "$temp/pg" -m fast -w stop > /dev/null || return 1
    fi
    rm -rf "$temp"
}
trap cleanup EXIT
port() { node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"; }
secret=$(node -p "require('crypto').randomBytes(24).toString('hex')")
printf '%s\n' "$secret" >"$temp/pass"
pg=$(port)
initdb -D "$temp/pg" -U ovateo_check -E UTF8 --locale=C --auth=scram-sha-256 --pwfile="$temp/pass" >/dev/null
pg_ctl -D "$temp/pg" -w -l "$temp/pg.log" -o "-p $pg -k $temp -h 127.0.0.1 -c shared_buffers=32MB -c fsync=off -c synchronous_commit=off" start >/dev/null
r=$(port)
printf 'bind 127.0.0.1\nport %s\nrequirepass %s\nsave ""\nappendonly no\ndir %s\n' "$r" "$secret" "$temp" >"$temp/cache.conf"
"$redis" "$temp/cache.conf" >"$temp/redis.log" 2>&1 &
redis_pid=$!
for ((attempt=0;attempt<60;attempt++));do
    if grep -qi 'Ready to accept connections' "$temp/redis.log"; then break;fi
    sleep 0.1
done
kill -0 "$redis_pid"
grep -qi 'Ready to accept connections' "$temp/redis.log"
export TEST_DATABASE_URL="postgresql://ovateo_check:$secret@127.0.0.1:$pg/postgres"
export TEST_REDIS_URL="redis://:$secret@127.0.0.1:$r"
unset RECEIPT_FILE STATEMENT_FILE
export NODE_ENV=test
if [[ ${1:-} == --mac ]];then
    export OVATEO_TEST_ISOLATED=yes OVATEO_SWIFT_ROOT="${OVATEO_SWIFT_ROOT:-$PWD/macos}"
    cd macos
    shift
else
    cd api
fi
nice -n 12 ../../node_modules/.bin/vitest run --no-cache --no-fsModuleCache --maxWorkers=1 --no-file-parallelism "$@"
