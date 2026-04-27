"""
POST /feedback

Public endpoint — no auth required. Accepts a feedback submission and
sends it to the configured destination address via Brevo's transactional
email API. Rate-limited to 3 requests per minute per IP to prevent abuse.
"""
import logging
from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
import httpx

from app.core.config import settings
from app.core.rate_limit import limiter

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/feedback", tags=["feedback"])


class FeedbackBody(BaseModel):
    name: str = Field(default="", max_length=200)
    email: str = Field(default="", max_length=320)
    message: str = Field(min_length=1, max_length=5000)


@router.post("")
@limiter.limit("3/minute")
async def submit_feedback(request: Request, body: FeedbackBody):
    if not settings.BREVO_API_KEY:
        logger.warning("Feedback submitted but BREVO_API_KEY is not configured")
        return {"ok": True}

    sender_label = body.name.strip() or "Anonymous"
    subject = f"Feedback from {sender_label}"
    text_body = body.message.strip()
    if body.name.strip():
        text_body = f"Name: {body.name.strip()}\n\n{text_body}"
    if body.email.strip():
        text_body = f"Email: {body.email.strip()}\n{text_body}"

    payload: dict = {
        "sender": {
            "name": "Macros App Feedback",
            "email": settings.FEEDBACK_FROM_EMAIL,
        },
        "to": [{"email": settings.FEEDBACK_TO_EMAIL}],
        "subject": subject,
        "textContent": text_body,
    }
    if body.email.strip():
        payload["replyTo"] = {"email": body.email.strip()}

    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={"api-key": settings.BREVO_API_KEY, "Content-Type": "application/json"},
            json=payload,
        )
        resp.raise_for_status()

    logger.info("Feedback sent from %s", body.email.strip() or "anonymous")
    return {"ok": True}
