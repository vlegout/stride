#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
    PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-5}" \
        uv run alembic -c python/alembic.ini -x wait_for_db upgrade head
fi

exec "$@"
