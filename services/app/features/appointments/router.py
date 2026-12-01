"""
Appointment routes — CRUD with IDOR protection on patient ownership.
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_tenant
from app.features.auth.models import Tenant
from app.features.appointments.schemas import (
    AppointmentCreate,
    AppointmentListResponse,
    AppointmentResponse,
)
from app.features.appointments import service as appointment_service

logger = logging.getLogger("careremind.appointments")

router = APIRouter()


@router.get("/", response_model=AppointmentListResponse)
async def list_appointments(
    patient_id: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    per_page: int = Query(default=20, ge=1, le=100),
    tenant: Tenant = Depends(get_current_tenant),
    db: AsyncSession = Depends(get_db),
):
    """List appointments for the authenticated doctor (paginated, filterable by patient)."""
    try:
        appointments, total = await appointment_service.list_appointments(
            tenant_id=str(tenant.id),
            db=db,
            patient_id=patient_id,
            page=page,
            per_page=per_page,
        )
        return AppointmentListResponse(
            appointments=[AppointmentResponse.model_validate(a) for a in appointments],
            total=total,
            page=page,
            per_page=per_page,
        )
    except Exception as e:
        logger.error("Failed to fetch appointments: %s", e)
        raise HTTPException(status_code=500, detail="Failed to fetch appointments")


@router.post("/", response_model=AppointmentResponse, status_code=201)
async def create_appointment(
    data: AppointmentCreate,
    tenant: Tenant = Depends(get_current_tenant),
    db: AsyncSession = Depends(get_db),
):
    """
    Create a new appointment.
    IDOR protected — verifies the patient_id belongs to the authenticated doctor.
    """
    try:
        appointment = await appointment_service.create_appointment(
            tenant_id=str(tenant.id),
            data=data,
            db=db,
        )
        logger.info(
            "Appointment created: id=%s, patient_id=%s, visit_date=%s, next_visit=%s",
            appointment.id,
            appointment.patient_id,
            appointment.visit_date,
            appointment.next_visit_date,
        )
        return appointment
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to create appointment: %s", e)
        raise HTTPException(status_code=500, detail="Failed to create appointment")


@router.get("/{appointment_id}", response_model=AppointmentResponse)
async def get_appointment(
    appointment_id: str,
    tenant: Tenant = Depends(get_current_tenant),
    db: AsyncSession = Depends(get_db),
):
    """Get a single appointment by ID (IDOR protected)."""
    return await appointment_service.get_appointment(
        tenant_id=str(tenant.id),
        appointment_id=appointment_id,
        db=db,
    )
