.PHONY: dev dev-api dev-worker dev-frontend dev-local test migrate logs build clean

# ── Development ───────────────────────────────────────────────
dev:
	docker compose up api worker frontend

dev-local:
	docker compose --profile local up

dev-api:
	docker compose up api

dev-worker:
	docker compose up worker

dev-frontend:
	docker compose up frontend

# ── Database ──────────────────────────────────────────────────
migrate:
	docker compose exec -e PYTHONPATH= api alembic upgrade head

migrate-local:
	cd services && venv/Scripts/alembic upgrade head

# ── Testing ───────────────────────────────────────────────────
test:
	docker compose exec -e TESTING=true -e DATABASE_URL=sqlite+aiosqlite:////tmp/careremind_test.db -e UPSTASH_REDIS_URL=redis://localhost:6379 -e ENVIRONMENT=testing api pytest tests/ --ignore=tests/test_e2e.py -q --tb=short

test-local:
	cd services && venv/Scripts/pytest

# ── Operations ────────────────────────────────────────────────
logs:
	docker compose logs -f

logs-api:
	docker compose logs -f api

logs-worker:
	docker compose logs -f worker

logs-frontend:
	docker compose logs -f frontend

build:
	docker compose build

clean:
	docker compose down -v
