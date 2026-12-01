"""
Admin routes — Platform overview stats and tenant listing for Admin Panel.
"""

import logging
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_tenant
from app.features.auth.models import Tenant
from app.features.patients.models import Patient
from app.features.reminders.models import Reminder
from app.features.upload.models import UploadLog

logger = logging.getLogger("careremind.admin")

router = APIRouter()


class AdminTenantSummary(BaseModel):
    """Tenant summary returned in admin tenant listing."""

    id: str
    doctor_name: str
    clinic_name: str
    email: str
    specialty: Optional[str] = None
    plan: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AdminPlatformStats(BaseModel):
    """Aggregate platform statistics."""

    total_tenants: int
    total_patients: int
    total_reminders: int
    total_uploads: int


def _require_admin(tenant: Tenant = Depends(get_current_tenant)) -> Tenant:
    """Restrict admin endpoints to configured admin emails when ADMIN_EMAILS is set."""
    allowed = settings.admin_email_list
    if allowed and tenant.email.lower() not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    if not allowed and settings.is_production:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access not configured in production",
        )
    return tenant


@router.get("/stats", response_model=AdminPlatformStats)
async def get_platform_stats(
    _admin: Tenant = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Get aggregate counts across tenants, patients, reminders, and uploads."""
    tenants_count = (await db.execute(select(func.count(Tenant.id)))).scalar() or 0
    patients_count = (await db.execute(select(func.count(Patient.id)))).scalar() or 0
    reminders_count = (await db.execute(select(func.count(Reminder.id)))).scalar() or 0
    uploads_count = (await db.execute(select(func.count(UploadLog.id)))).scalar() or 0

    return AdminPlatformStats(
        total_tenants=tenants_count,
        total_patients=patients_count,
        total_reminders=reminders_count,
        total_uploads=uploads_count,
    )


@router.get("/tenants", response_model=list[AdminTenantSummary])
async def list_tenants(
    limit: int = Query(default=100, ge=1, le=500),
    _admin: Tenant = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
):
    """List registered doctor tenants ordered by most recently joined."""
    result = await db.execute(
        select(Tenant).order_by(Tenant.created_at.desc()).limit(limit)
    )
    tenants = result.scalars().all()
    return [
        AdminTenantSummary(
            id=t.id,
            doctor_name=t.doctor_name,
            clinic_name=t.clinic_name,
            email=t.email,
            specialty=t.specialty,
            plan=t.plan.value if hasattr(t.plan, "value") else str(t.plan),
            created_at=t.created_at,
        )
        for t in tenants
    ]
