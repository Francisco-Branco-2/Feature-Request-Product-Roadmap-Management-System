#!/usr/bin/env bash
set -Eeuo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required to run acceptance tests against disposable services." >&2
  exit 1
fi

run_id="$(date +%s)-$$"
mysql_container="erprms-test-mysql-${run_id}"
mailpit_container="erprms-test-mailpit-${run_id}"
mysql_port="${ERPRMS_TEST_MYSQL_PORT:-3310}"
smtp_port="${ERPRMS_TEST_SMTP_PORT:-1026}"
mailpit_port="${ERPRMS_TEST_MAILPIT_PORT:-8027}"

cleanup() {
  docker stop "$mysql_container" >/dev/null 2>&1 || true
  docker stop "$mailpit_container" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

docker run --rm --detach \
  --name "$mysql_container" \
  --publish "127.0.0.1:${mysql_port}:3306" \
  --env MYSQL_ROOT_PASSWORD=test-root \
  --env MYSQL_DATABASE=erprms \
  --env MYSQL_USER=erprms \
  --env MYSQL_PASSWORD=erprms \
  mysql:8.4

docker run --rm --detach \
  --name "$mailpit_container" \
  --publish "127.0.0.1:${smtp_port}:1025" \
  --publish "127.0.0.1:${mailpit_port}:8025" \
  axllent/mailpit

ready=false
for attempt in $(seq 1 60); do
  if docker exec "$mysql_container" mysqladmin ping -h 127.0.0.1 -uroot -ptest-root --silent; then
    ready=true
    break
  fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  echo "Disposable MySQL did not become ready." >&2
  exit 1
fi

export MYSQL_HOST=127.0.0.1
export MYSQL_PORT="$mysql_port"
export MYSQL_DATABASE=erprms
export MYSQL_USER=erprms
export MYSQL_PASSWORD=erprms
export MYSQL_ROOT_USER=root
export MYSQL_ROOT_PASSWORD=test-root
export SMTP_HOST=127.0.0.1
export SMTP_PORT="$smtp_port"
export SMTP_SECURE=false
export ERPRMS_TEST_MAILPIT_URL="http://127.0.0.1:${mailpit_port}"
export APP_URL=http://127.0.0.1:4173

npm run db:migrate -w server
npm run seed -w server
docker exec -i "$mysql_container" mysql --default-character-set=utf8mb4 -uerprms -perprms erprms < tests/e2e/fixtures.sql
npm run build
npm run test:e2e -- "$@"
