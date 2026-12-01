# CareRemind

**AI-powered, multi-tenant appointment reminder, register OCR, and clinic booking platform for Indian doctors via WhatsApp.**

CareRemind automates patient follow-up reminders and appointment scheduling for clinics. Doctors can ingest patient registers via **Excel spreadsheets**, **handwritten register photos (Vision OCR with human-in-the-loop review)**, or **direct WhatsApp uploads**, while patients receive multilingual reminders and book clinic slots with Razorpay payments and automated daily PDF schedules.

---

## System Architecture

CareRemind follows a **Modular Monolith** architecture: a single unified Python backend (`services/`) serves both the FastAPI REST/scheduler process and Celery background workers, paired with a React + TypeScript SPA (`frontend/`) served behind Nginx in Docker (or Vercel + Render in cloud deployments).

```mermaid
flowchart TB
    Client["Doctor / Patient Browser"] -->|HTTP :5173| Nginx["Frontend Container (Nginx + React 19 SPA)"]
    Nginx -->|"Static Assets & SPA Routes"| SPA["Vite Build (Tailwind + Zustand)"]
    Nginx -->|"/api/* & /health Proxy"| API["API Container (FastAPI + Gunicorn + APScheduler :8000)"]

    API -->|"Async ORM (asyncpg)"| PG[("PostgreSQL / Supabase")]
    API -->|"Cache & Distributed Locks"| Redis[("Redis / Upstash TLS")]
    API -->|"Enqueue Tasks (-Q careremind)"| Redis
    Redis -->|"Consume Tasks"| Worker["Worker Container (Celery 5.3)"]
    Worker -->|"Read/Write Records"| PG

    API -->|"Vision OCR & LLM"| AI["NVIDIA NIM / OpenAI / Groq"]
    API -->|"Payments & Webhooks"| Razorpay["Razorpay API"]
    API -->|"Storage Fallback / Uploads"| Storage["Supabase Storage / Local Disk"]
    Worker -->|"WhatsApp Delivery"| Meta["Meta WhatsApp Cloud API"]
```

---

## How the Codebase Works (Code Theory & Design)

### 1. Request Lifecycle & Middleware Stack (`services/app/main.py`)

Every HTTP request passes through an ordered ASGI middleware pipeline before reaching feature routers under `/api/v1/*`:

1. **`TimeoutMiddleware`** — Enforces per-route request timeouts (`REQUEST_TIMEOUT_DEFAULT=60s`, `REQUEST_TIMEOUT_UPLOAD=120s`, `REQUEST_TIMEOUT_HEALTH=5s`).
2. **`ErrorHandlerMiddleware`** — Catches unhandled exceptions cleanly and suppresses internal traces in production (`ENVIRONMENT=production`).
3. **`AuthMiddleware`** — Tracks request timing and skips auth noise on public paths (`/health`, `/docs`, `/api/v1/auth/*`, `/api/v1/webhooks/*`, `/api/v1/contact`).
4. **`TenantContextMiddleware`** — Attaches tenant context metadata for downstream request scoping.
5. **`RateLimiterMiddleware`** — Protects endpoints from abuse using SlowAPI (bypassed cleanly in `TESTING=true`).
6. **`SecurityHeadersMiddleware`** — Injects `X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection`, and HSTS headers.
7. **`AuditLogger`** — Records API activity into the `audit_logs` table.
8. **`CORSMiddleware`** — Parses `CORS_ORIGINS` for cross-origin browser requests.

During application startup (`lifespan`), FastAPI initializes a shared `httpx.AsyncClient` connection pool injected into the WhatsApp, Razorpay, OpenAI, and NVIDIA integration clients, starts an embedded `AsyncIOScheduler` with 6 background jobs, and registers `SIGTERM`/`SIGINT` handlers to drain the scheduler, HTTP pool, Redis client, and SQLAlchemy engine on shutdown.

---

### 2. Multi-Tenant Security & PII Encryption (`services/app/core/security.py`)

Patient privacy and tenant isolation are enforced at both the API and storage layers:

- **Password Hashing**: Uses Argon2 via `pwdlib.PasswordHash.recommended()`.
- **Stateless Auth**: Issues HS256 JWTs (`sub` = `tenant_id`, `email`, 24-hour expiry). Standard endpoints use `get_current_tenant` (`Authorization: Bearer <token>`), while browser file-download links (`/api/v1/booking/download-pdf`) use `get_current_tenant_flexible` so anchor downloads can pass `?token=<jwt>`.
- **Fernet Encryption + Deterministic HMAC Deduplication**:
  - Patient phone numbers and appointment clinical notes (`notes_encrypted`) are encrypted using **Fernet** (`FIELD_ENCRYPTION_KEY`) before hitting the database.
  - Because Fernet is non-deterministic (salted per encryption), `EncryptionService.hash_phone()` computes a deterministic **HMAC-SHA256** digest (`phone_hash`) using `FIELD_ENCRYPTION_KEY`. This allows duplicate detection per `(tenant_id, phone_hash)` without storing or querying plaintext phone numbers.
- **IDOR Protection**: Feature services (`patients`, `appointments`, `clinics`, `booking`) verify `record.tenant_id == current_tenant.id` before returning, modifying, or deleting any resource.

---

### 3. LangGraph AI Pipelines (`services/app/agents/`)

CareRemind models its multi-step AI and notification workflows as compiled **LangGraph** state machines (`StateGraph`) with optional **LangSmith** tracing (`app/core/langsmith.py`):

#### A. Ingestion & Human-in-the-Loop (HITL) Pipeline (`graphs/ingestion.py`)

```mermaid
flowchart LR
    Start(["Upload Request"]) --> HashCheck{"SHA-256 seen in 24h?"}
    HashCheck -->|"Yes (Cached)"| ReturnCached(["Return Cached / Already Processed"])
    HashCheck -->|"No"| Route{"_route_by_file_type"}

    Route -->|"excel"| Excel["extract_excel_node (ExcelAgent)"]
    Route -->|"photo (Step 1)"| OCR["OcrAgent (NVIDIA / OpenAI VLM)"]
    OCR --> Review["Save UploadLog (PENDING_REVIEW) -> Doctor Edits Table"]
    Review -->|"POST /upload/photo/confirm (Step 2)"| Route
    Route -->|"extracted_rows pre-injected"| Dedup["deduplicate_node"]

    Excel --> Dedup
    Dedup --> Persist["save_to_db_node (Encrypt + Save + Schedule)"]
    Persist --> Done(["END"])
```

- **Idempotency**: `upload/router.py` computes a SHA-256 hash (`file_hash`) of uploaded bytes and checks `UploadLog` over a 24-hour window (`_DEDUP_WINDOW_HOURS`) so duplicate register photos or Excel sheets are not re-processed.
- **Excel Path (Automatic)**: `POST /api/v1/upload/excel` runs `Orchestrator.process("excel", ...)` end-to-end (`extract_excel` → `deduplicate` → `save_to_db`).
- **Photo Path (Human-in-the-Loop)**:
  1. `POST /api/v1/upload/photo` calls `OcrAgent` (NVIDIA NIM Vision / OpenAI GPT-4o Mini), stores extracted JSON rows in `UploadLog` with `status=PENDING_REVIEW`, and returns them to the UI without writing patients yet.
  2. The doctor reviews, edits, or removes rows in the frontend table (including bulk visit date assignment) and submits `POST /api/v1/upload/photo/confirm`.
  3. The confirm endpoint invokes `ingestion_graph` with `extracted_rows` pre-injected into `IngestionState`, so `_route_by_file_type` bypasses extraction and jumps directly to `deduplicate` → `save_to_db`.

#### B. Scheduling & Notification Pipelines (`graphs/scheduling.py`, `graphs/notification.py`)

```mermaid
flowchart LR
    subgraph Scheduling ["Scheduling Graph"]
        S1["resolve_specialty_node"] -->|"timings present"| S2["create_reminders_node"]
        S1 -->|"no timings"| S_END(["END"])
        S2 --> S_END
    end

    subgraph Notification ["Notification Graph"]
        N1["load_context_node"] -->|"ok"| N2["check_optout_node"]
        N2 -->|"active"| N3["decrypt_phone_node"]
        N3 -->|"decrypted"| N4["generate_message_node"]
        N4 --> N5["try_whatsapp_node"]
        N5 --> N_END(["END"])
    end
```

- **Specialty Registry (`app/specialty/`)**: Maps specialties (`general`, `dental`, `eye`, `orthopedic`, `pediatric`, `skin`, `diagnosis`) to follow-up timing rules and tone, with `CustomSpecialty` preserving any free-text specialty entered during signup.
- **Multilingual Templates (`app/languages/`)**: Generates localized reminder content across `english`, `hindi`, `tamil`, `marathi`, and `bengali`, with optional LLM enhancement (Groq / OpenAI) and automatic template fallback when API keys are omitted.
- **Opt-Out Enforcement**: Inbound `STOP` / opt-out messages via `POST /api/v1/webhooks/whatsapp` mark `patient.is_optout = True`, and `check_optout_node` halts delivery for opted-out patients.

---

### 4. Booking Concurrency, Daily PDFs & Background Jobs

```mermaid
sequenceDiagram
    participant P as Patient / Client
    participant API as FastAPI (/api/v1/booking)
    participant DB as PostgreSQL
    participant RP as Razorpay
    participant PDF as ReportLab PDF

    P->>API: GET /slots (clinic_location_id, booking_date >= tomorrow)
    API->>DB: Query active reserved/confirmed slots (9 AM - 5 PM, 30m)
    API-->>P: Available slots
    P->>API: POST /reserve (10-min temporary hold)
    API->>DB: Insert Booking (status=reserved, expires_at=+10m)
    API->>RP: Create Razorpay Order
    API-->>P: order_id + reservation countdown
    P->>API: POST /confirm (payment signature)
    API->>RP: Verify HMAC signature
    API->>DB: Mark status=confirmed & assign serial_number
    API->>PDF: Generate patient bill PDF
    API-->>P: Confirmation + serial # + bill URL
```

- **Double-Booking Prevention**: `bookings` enforces a partial unique index (`idx_unique_active_slot`) on `(clinic_location_id, booking_date, slot_time)` where `status IN ('reserved', 'confirmed')`.
- **APScheduler + Redis Distributed Locking (`app/scheduler/jobs.py`)**:
  - `generate_daily_schedules_job` (12:00 AM IST): Assigns serial numbers, generates daily schedule PDFs with online bookings + walk-in slots (`ReportLab`), and sends them to the doctor's WhatsApp.
  - `cleanup_expired_reservations_job` (every 5 min): Releases expired `reserved` holds after 10 minutes.
  - Task dispatchers at 9:00 AM, 9:30 AM, 11:00 AM, and 12:00 AM IST enqueue Celery jobs onto the isolated `careremind` queue.
  - `distributed_lock` uses Redis `SET NX EX` with a Lua release script so multi-replica API deployments never run the same cron twice (failing open if Redis is temporarily unreachable).

---

### 5. Frontend Architecture (`frontend/src/`)

- **Guest Preview Sandbox (`context/GuestModeContext.tsx`)**: Unauthenticated visitors can browse `/dashboard`, `/patients` (Online Bookings), `/reminders`, `/upload`, `/settings`, and `/billing` using sample data (`data/demoData.ts`) with a sticky `GuestBanner`. Any mutating action calls `requireAuth()`, prompting `GuestAuthModal`.
- **Onboarding Wizard (`pages/Onboarding.tsx`)**: 3-step setup flow (Doctor/Clinic Profile → Primary Clinic Location → Quick Start to Upload/Dashboard).
- **Live Bookings & On-Demand PDF (`pages/Patients.tsx`)**: Auto-refreshes every 30 seconds, filters by date/clinic, and streams daily PDFs from `/api/v1/booking/download-pdf`.
- **Multi-Clinic Settings & Admin (`pages/Settings.tsx`, `pages/Admin.tsx`)**: Full clinic location CRUD, profile updates, and platform admin metrics (`/api/v1/admin/stats` & `/api/v1/admin/tenants`).
- **Nginx Reverse Proxy (`frontend/nginx.conf`)**: In Docker, Nginx serves the built Vite bundle on port `5173` and proxies `/api/` and `/health` directly to `http://api:8000`, eliminating CORS friction and supporting 25 MB register photo uploads.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend API** | FastAPI `0.109`, Python `3.11`, SQLAlchemy `2.0` (async), Pydantic `v2`, Alembic, Gunicorn + Uvicorn |
| **AI & Agents** | LangGraph, LangChain Core, LangSmith, NVIDIA NIM Vision, OpenAI GPT-4o Mini, Groq |
| **Background & Scheduling** | Celery `5.3` (`kombu`), Redis (`redis-py` / Upstash TLS), APScheduler `3.10` |
| **Frontend** | React `19`, TypeScript, Vite `6`, Tailwind CSS `v4`, Zustand, Axios, React Router `6`, Lucide |
| **Integrations & Docs** | Meta WhatsApp Cloud API, Razorpay, ReportLab (PDF), `aiosmtplib`, Supabase Storage |
| **Containers & CI** | Docker, Docker Compose, Nginx `1.27`, GitHub Actions (`pytest` + `ruff`), Render & Vercel |

---

## Project Structure

```text
careremind/
├── docker-compose.yml            # Orchestrates frontend, api, worker (+ optional local postgres/redis)
├── Makefile                      # Shortcuts: make dev, make dev-local, make test, make build
├── render.yaml                   # Render blueprint for api + worker containers
├── .env.example                  # Root environment template
├── docs/
│   ├── HLD.md                    # High-Level Design & architecture reference
│   └── api.md                    # REST API endpoint specifications
├── frontend/
│   ├── Dockerfile                # Multi-stage Node 20 build -> Nginx 1.27 runtime
│   ├── nginx.conf                # SPA routing + /api/ & /health proxy to api:8000
│   ├── package.json
│   └── src/
│       ├── api/                  # Axios clients (auth, booking, clinics, contact, patients, upload, etc.)
│       ├── components/           # Layout, Sidebar, Header, GuestBanner, GuestAuthModal, blocks/
│       ├── context/              # GuestModeContext
│       ├── data/                 # Demo sandbox data
│       ├── pages/                # Landing, Login, Onboarding, Dashboard, Upload, Patients, Reminders, Billing, Settings, Admin
│       └── store/                # Zustand authStore & tenantStore
├── services/                     # Unified Backend (API + Celery Worker + Alembic + Tests)
│   ├── Dockerfile                # Multi-stage Python 3.11-slim image (non-root appuser)
│   ├── requirements.txt
│   ├── alembic.ini & alembic/    # Database migrations
│   ├── pytest.ini
│   ├── scripts/                  # seed_db.py, reencrypt_patients.py
│   ├── tests/                    # Pytest unit & integration suite (73 tests + test_e2e.py)
│   └── app/
│       ├── main.py               # FastAPI app, middleware chain, lifespan, health checks
│       ├── agents/               # LangGraph graphs, nodes, state, ExcelAgent, OcrAgent
│       ├── core/                 # config, database, security, cache, storage, pdf_generator, integrations/
│       ├── features/             # admin, appointments, audit, auth, billing, booking, clinics, contact, dashboard, patients, reminders, upload, webhooks
│       ├── languages/            # English, Hindi, Tamil, Marathi, Bengali templates
│       ├── middleware/           # Auth, rate limiter, security headers, timeout, audit, error handler
│       ├── scheduler/            # APScheduler jobs + Redis distributed lock
│       ├── specialty/            # Specialty timing/message rules + CustomSpecialty
│       └── worker/               # Celery app + async background tasks
└── supabase/
    └── migrations/               # Initial SQL schema reference
```

---

## Quick Start with Docker

### Prerequisites
- **Docker & Docker Compose** (only requirement for the containerized stack)
- An `.env` file copied from `.env.example` (external API keys are optional; the app degrades gracefully for demo/development)

### 1. Run the Full Stack (`frontend` + `api` + `worker`)

```bash
# 1. Configure environment variables
cp .env.example .env

# 2. Build and start frontend, API, and Celery worker
docker compose up --build
```

Once running:
- **Frontend**: [http://localhost:5173](http://localhost:5173)
- **Backend API**: [http://localhost:8000](http://localhost:8000)
- **Interactive API Docs (Swagger)**: [http://localhost:8000/docs](http://localhost:8000/docs) (enabled when `ENVIRONMENT != production`)

### 2. Optional Self-Contained Local Postgres + Redis

If you do not want to connect to external Supabase/Upstash instances, start the `local` profile:

```bash
docker compose --profile local up --build
```

Update `DATABASE_URL` and `UPSTASH_REDIS_URL` in `.env` to point at `postgres:5432` and `redis:6379`, then run migrations and seed demo accounts:

```bash
docker compose exec api alembic upgrade head
docker compose exec api python -m scripts.seed_db
```

### 3. Useful `Makefile` Commands

```bash
make build         # Build frontend, api, and worker images
make dev           # Start api, worker, and frontend
make dev-local     # Start stack including local postgres & redis containers
make test          # Run the backend pytest suite inside the api container
make migrate       # Run Alembic migrations inside the api container
make logs          # Follow all container logs
make clean         # Stop containers and remove volumes
```

---

## Manual Local Setup (Without Docker)

**Backend (`services/`)**:
```bash
cd services
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
python -m scripts.seed_db
uvicorn app.main:app --reload --port 8000
```

**Celery Worker** (optional, separate terminal):
```bash
cd services
source venv/bin/activate
celery -A app.worker.celery_app worker --loglevel=info -Q careremind
```

**Frontend (`frontend/`)**:
```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

---

## Testing & Linting

```bash
# Run unit & integration tests inside Docker (SQLite test DB)
make test

# Or run locally inside services/
cd services
TESTING=true python -m pytest tests/ --ignore=tests/test_e2e.py -q

# Backend formatting & lint (matches CI)
cd services
ruff format --check app/
ruff check app/ --ignore E501,F401

# Frontend type-check & production build
cd frontend
npm run lint
npm run build
```

---

## License

This project is licensed under the MIT License.
