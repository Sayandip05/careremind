"""Tests for admin endpoints and appointment detail + note encryption."""

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.appointments.models import Appointment


@pytest.mark.asyncio
class TestAdminEndpoints:
    """GET /api/v1/admin/*"""

    async def test_admin_requires_auth(self, client: AsyncClient):
        resp_stats = await client.get("/api/v1/admin/stats")
        resp_tenants = await client.get("/api/v1/admin/tenants")
        assert resp_stats.status_code in (401, 403)
        assert resp_tenants.status_code in (401, 403)

    async def test_admin_stats_and_tenants(
        self, client: AsyncClient, auth_headers: dict, sample_tenant_data: dict
    ):
        stats_resp = await client.get("/api/v1/admin/stats", headers=auth_headers)
        assert stats_resp.status_code == 200
        stats = stats_resp.json()
        assert stats["total_tenants"] >= 1
        assert "total_patients" in stats
        assert "total_reminders" in stats
        assert "total_uploads" in stats

        tenants_resp = await client.get("/api/v1/admin/tenants", headers=auth_headers)
        assert tenants_resp.status_code == 200
        tenants = tenants_resp.json()
        assert len(tenants) >= 1
        assert tenants[0]["email"] == sample_tenant_data["email"]


@pytest.mark.asyncio
class TestAppointmentDetailAndEncryption:
    """GET /api/v1/appointments/{id} and notes encryption."""

    async def test_create_encrypts_notes_and_get_by_id(
        self,
        client: AsyncClient,
        auth_headers: dict,
        db_session: AsyncSession,
    ):
        patient_resp = await client.post(
            "/api/v1/patients/",
            json={"name": "Sita Devi", "phone": "9876543211"},
            headers=auth_headers,
        )
        assert patient_resp.status_code == 201
        patient_id = patient_resp.json()["id"]

        secret_note = "Mild hypertension follow-up"
        appt_resp = await client.post(
            "/api/v1/appointments/",
            json={
                "patient_id": patient_id,
                "visit_date": date.today().isoformat(),
                "notes": secret_note,
            },
            headers=auth_headers,
        )
        assert appt_resp.status_code == 201
        appt_id = appt_resp.json()["id"]

        # Verify notes are stored encrypted in DB
        result = await db_session.execute(
            select(Appointment).where(Appointment.id == appt_id)
        )
        stored = result.scalar_one()
        assert stored.notes_encrypted is not None
        assert stored.notes_encrypted != secret_note

        # Verify GET /{appointment_id} returns the appointment
        detail_resp = await client.get(
            f"/api/v1/appointments/{appt_id}", headers=auth_headers
        )
        assert detail_resp.status_code == 200
        assert detail_resp.json()["id"] == appt_id

    async def test_get_nonexistent_appointment_returns_404(
        self, client: AsyncClient, auth_headers: dict
    ):
        resp = await client.get(
            "/api/v1/appointments/00000000-0000-0000-0000-000000000000",
            headers=auth_headers,
        )
        assert resp.status_code == 404
