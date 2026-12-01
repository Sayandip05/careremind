from pathlib import Path

from pydantic_settings import BaseSettings

# Resolve .env from repo root (4 levels up from this file: app/core/config.py)
# careremind/services/app/core/config.py -> careremind/
_REPO_ROOT = Path(__file__).resolve().parent.parent.parent.parent
_ENV_FILE = _REPO_ROOT / ".env"


class Settings(BaseSettings):
    """
    Application configuration loaded from environment variables.
    All values have sensible defaults for local development.
    In production, set these via .env file or environment variables.
    """

    # ── Environment ──────────────────────────────────────────
    ENVIRONMENT: str = "development"  # development | staging | production

    # ── Database (Supabase PostgreSQL) ───────────────────────
    DATABASE_URL: str = "postgresql+asyncpg://user:password@localhost:5432/careremind"

    # ── Supabase (Storage & SDK) ─────────────────────────────
    SUPABASE_URL: str = ""
    SUPABASE_KEY: str = ""  # service_role key for backend

    # ── Cache & Queue (Upstash Redis — TLS required) ─────────
    # Paste the full URL from Upstash Console → Redis → Connect → Python.
    # Format: rediss://:<password>@<host>:<port>
    # The `rediss://` prefix (double-s) enables TLS — never use plain redis://
    UPSTASH_REDIS_URL: str = "rediss://:password@host:6379"
    # REST HTTP credentials (Upstash REST SDK / direct HTTP calls)
    UPSTASH_REDIS_REST_URL: str = ""
    UPSTASH_REDIS_REST_TOKEN: str = ""

    # Legacy alias kept for backward compatibility — always derived from
    # UPSTASH_REDIS_URL so you only have ONE place to change.
    @property
    def REDIS_URL(self) -> str:  # noqa: N802  (upper-case to match existing references)
        return self.UPSTASH_REDIS_URL

    # ── Authentication ───────────────────────────────────────
    JWT_SECRET_KEY: str = "change-me-in-production-minimum-32-chars"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRY_HOURS: int = 24
    ADMIN_EMAILS: str = ""  # Optional comma-separated list of admin emails

    # ── Social OAuth Logins ──────────────────────────────────
    ENABLE_GOOGLE_OAUTH: bool = False
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = ""

    ENABLE_FACEBOOK_OAUTH: bool = False
    FACEBOOK_CLIENT_ID: str = ""
    FACEBOOK_CLIENT_SECRET: str = ""
    FACEBOOK_REDIRECT_URI: str = ""

    # ── Patient Data Encryption ──────────────────────────────
    FIELD_ENCRYPTION_KEY: str = ""

    # ── AI — Message Generation ──────────────────────────────
    GROQ_API_KEY: str = ""
    OPENAI_API_KEY: str = ""
    OPENAI_API_URL: str = "https://api.openai.com/v1/chat/completions"

    # ── WhatsApp (Meta Cloud API) ────────────────────────────
    META_WHATSAPP_TOKEN: str = ""
    META_PHONE_NUMBER_ID: str = ""
    META_WHATSAPP_API_VERSION: str = "v21.0"
    META_WEBHOOK_VERIFY_TOKEN: str = ""

    # ── Vision OCR ───────────────────────────────────────────
    VISION_BACKEND: str = "nvidia"  # nvidia | openai | textract
    NVIDIA_API_KEY: str = ""
    NVIDIA_API_URL: str = "https://integrate.api.nvidia.com/v1/chat/completions"
    GOOGLE_VISION_KEY: str = ""

    # ── Storage ──────────────────────────────────────────────
    STORAGE_BACKEND: str = "supabase"  # supabase | s3 | local

    # ── AWS (leave empty until migration) ────────────────────
    AWS_S3_BUCKET: str = ""
    AWS_ACCESS_KEY: str = ""
    AWS_SECRET_KEY: str = ""
    AWS_TEXTRACT_REGION: str = ""

    # ── Payments (V2 — Booking) ─────────────────────────────
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""
    RAZORPAY_API_URL: str = "https://api.razorpay.com/v1"

    # ── API Base URL (for OAuth callbacks) ───────────────────
    API_BASE_URL: str = "http://localhost:8000"
    FRONTEND_URL: str = "http://localhost:5173"  # Vite dev server

    # ── CORS ─────────────────────────────────────────────────
    CORS_ORIGINS: str = (
        "http://localhost:5173,http://localhost:3000,http://localhost:3002"
    )

    # ── Monitoring ───────────────────────────────────────────
    ENABLE_SENTRY: bool = False
    SENTRY_DSN: str = ""

    # ── LangSmith (Agent Tracing & Monitoring) ───────────────
    ENABLE_LANGSMITH: bool = False
    LANGSMITH_API_KEY: str = ""
    LANGSMITH_PROJECT: str = "careremind-agents"
    LANGSMITH_ENDPOINT: str = "https://api.smith.langchain.com"

    # ── Background Workers ───────────────────────────────────
    ENABLE_CELERY: bool = False  # Set to True if using Celery workers

    # ── Database Pool ────────────────────────────────────────
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10

    # ── HTTP Client Timeouts (seconds) ───────────────────────
    HTTP_TIMEOUT_DEFAULT: int = 30
    HTTP_TIMEOUT_LONG: int = 90  # For AI/OCR requests
    HTTP_MAX_CONNECTIONS: int = 100
    HTTP_MAX_KEEPALIVE: int = 20

    # ── Request Timeouts (seconds) ───────────────────────────
    REQUEST_TIMEOUT_DEFAULT: int = 60  # Normal API requests
    REQUEST_TIMEOUT_UPLOAD: int = 120  # File uploads (Excel/Photo)
    REQUEST_TIMEOUT_HEALTH: int = 5  # Health checks

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a list."""
        return [
            origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()
        ]

    @property
    def admin_email_list(self) -> set[str]:
        """Parse comma-separated admin emails into a normalized set."""
        return {
            email.strip().lower()
            for email in self.ADMIN_EMAILS.split(",")
            if email.strip()
        }

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"

    @property
    def redis_is_tls(self) -> bool:
        """True when the configured Redis URL uses TLS (rediss://)."""
        return self.UPSTASH_REDIS_URL.startswith("rediss://")

    model_config = {
        "env_file": str(_ENV_FILE),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


settings = Settings()
