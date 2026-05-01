"""
POST /feedback

Public endpoint — no auth required. Accepts a feedback submission and
sends it to the configured destination address via Brevo's transactional
email API. Rate-limited to 3 requests per minute per IP to prevent abuse.
Honeypot field (website) silently discards bot submissions.
"""
import logging
from fastapi import APIRouter, Request
from pydantic import BaseModel, EmailStr, Field
import httpx

from app.core.config import settings
from app.core.rate_limit import limiter

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/feedback", tags=["feedback"])


class FeedbackBody(BaseModel):
    name: str = Field(default="", max_length=200)
    email: EmailStr | None = Field(default=None)
    message: str = Field(min_length=1, max_length=5000)
    website: str = Field(default="", max_length=200)  # honeypot — must be empty


@router.post("")
@limiter.limit("3/minute")
async def submit_feedback(request: Request, body: FeedbackBody):
    # Honeypot: bots fill hidden fields, humans don't
    if body.website:
        logger.info("Honeypot triggered — discarding bot submission")
        return {"ok": True}

    if not settings.BREVO_API_KEY:
        logger.warning("Feedback submitted but BREVO_API_KEY is not configured")
        return {"ok": True}

    email_str = str(body.email) if body.email else ""
    sender_label = body.name.strip() or "Anonymous"
    subject = f"Feedback from {sender_label}"
    text_body = body.message.strip()
    if body.name.strip():
        text_body = f"Name: {body.name.strip()}\n\n{text_body}"
    if email_str:
        text_body = f"Email: {email_str}\n{text_body}"

    payload: dict = {
        "sender": {
            "name": "Macros App Feedback",
            "email": settings.FEEDBACK_FROM_EMAIL,
        },
        "to": [{"email": settings.FEEDBACK_TO_EMAIL}],
        "subject": subject,
        "textContent": text_body,
    }
    if email_str:
        payload["replyTo"] = {"email": email_str}

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": settings.BREVO_API_KEY, "Content-Type": "application/json"},
                json=payload,
            )
            resp.raise_for_status()
    except httpx.HTTPStatusError as exc:
        logger.error(
            "Brevo rejected feedback email: status=%s body=%s",
            exc.response.status_code,
            exc.response.text,
        )
        raise
    except httpx.RequestError as exc:
        logger.error("Brevo request failed: %s", exc)
        raise

    logger.info("Feedback sent from %s", email_str or "anonymous")
    return {"ok": True}
