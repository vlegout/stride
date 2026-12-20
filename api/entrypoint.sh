#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
    uv run alembic -c python/alembic.ini upgrade head
fi

exec "$@"
