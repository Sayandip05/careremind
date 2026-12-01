"""Tests for contact form DB persistence and tenant notification preferences."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.contact.models import ContactSubmission


@pytest.mark.asyncio
async def test_contact_persists_to_database(
    client: AsyncClient, db_session: AsyncSession
):
    """POST /api/v1/contact/ saves the inquiry into contact_submissions."""
    payload = {
        "name": "Dr. Meera Nair",
        "email": "meera@clinic.in",
        "phone": "+919876543210",
        "subject": "Clinic onboarding question",
        "message": "We run two dental clinics in Pune and want multi-clinic support.",
    }
    resp = await client.post("/api/v1/contact/", json=payload)
    assert resp.status_code == 200
    assert resp.json()["success"] is True

    result = await db_session.execute(
        select(ContactSubmission).where(ContactSubmission.email == "meera@clinic.in")
    )
    saved = result.scalar_one_or_none()
    assert saved is not None
    assert saved.name == "Dr. Meera Nair"
    assert saved.subject == "Clinic onboarding question"


@pytest.mark.asyncio
async def test_update_notification_preferences(
    client: AsyncClient, auth_headers: dict
):
    """PATCH /api/v1/auth/me persists whatsapp_reminders_enabled & daily_pdf_enabled."""
    patch_resp = await client.patch(
        "/api/v1/auth/me",
        json={
            "whatsapp_reminders_enabled": False,
            "daily_pdf_enabled": False,
        },
        headers=auth_headers,
    )
    assert patch_resp.status_code == 200
    data = patch_resp.json()
    assert data["whatsapp_reminders_enabled"] is False
    assert data["daily_pdf_enabled"] is False

    me_resp = await client.get("/api/v1/auth/me", headers=auth_headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["whatsapp_reminders_enabled"] is False
    assert me_resp.json()["daily_pdf_enabled"] is False
