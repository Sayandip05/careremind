#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
    echo "Running Alembic database migrations..."
    # Clear PYTHONPATH so /app/alembic/ doesn't shadow the alembic library
    PYTHONPATH="" alembic upgrade head
fi

exec "$@"
