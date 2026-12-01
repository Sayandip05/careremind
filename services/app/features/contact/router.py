"""
Contact form endpoint — public, no auth required.
Persists inquiries to PostgreSQL (contact_submissions).
"""

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.features.contact.models import ContactSubmission

logger = logging.getLogger(__name__)

router = APIRouter()


class ContactRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    phone: str = Field(default="", max_length=15)
    subject: str = Field(..., min_length=3, max_length=200)
    message: str = Field(..., min_length=10, max_length=2000)


class ContactResponse(BaseModel):
    success: bool
    message: str


@router.post("/", response_model=ContactResponse)
async def submit_contact(
    payload: ContactRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Accept a contact form submission from the landing page and persist it.
    Public endpoint — no authentication required.
    """
    try:
        submission = ContactSubmission(
            id=str(uuid.uuid4()),
            name=payload.name,
            email=payload.email,
            phone=payload.phone or None,
            subject=payload.subject,
            message=payload.message,
        )
        db.add(submission)
        await db.flush()
        logger.info("Contact form submitted by %s <%s>", payload.name, payload.email)

        return ContactResponse(
            success=True,
            message="Thank you for reaching out! We'll get back to you within 24 hours.",
        )
    except Exception as e:
        logger.error("Contact form error: %s", e)
        raise HTTPException(status_code=500, detail="Failed to submit contact form.")
