"""In-memory staff-visible assistance request events for local demonstrations."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictStr, field_validator

router = APIRouter(prefix="/api/dev/assistance", tags=["demo assistance"])


class AssistanceRequestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: StrictStr = Field(min_length=1, max_length=120)

    @field_validator("session_id")
    @classmethod
    def session_id_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("session_id must not be blank")
        return value


class AssistanceEvent(BaseModel):
    id: str
    session_id: str
    created_at: datetime
    status: str


_events: list[AssistanceEvent] = []


@router.post("/requests")
async def create_assistance_request(payload: AssistanceRequestInput) -> dict[str, object]:
    existing = next(
        (
            event
            for event in reversed(_events)
            if event.session_id == payload.session_id and event.status == "pending"
        ),
        None,
    )
    if existing:
        return {"event": existing.model_dump(mode="json"), "duplicate": True}
    event = AssistanceEvent(
        id=f"assist-{uuid4()}",
        session_id=payload.session_id,
        created_at=datetime.now(UTC),
        status="pending",
    )
    _events.append(event)
    if len(_events) > 100:
        del _events[:-100]
    return {"event": event.model_dump(mode="json"), "duplicate": False}


@router.get("/requests")
async def list_assistance_requests() -> list[dict[str, object]]:
    """Staff-visible local event feed; no personal data or persistence."""
    return [event.model_dump(mode="json") for event in _events]


@router.post("/requests/{event_id}/resolve")
async def resolve_assistance_request(event_id: str) -> dict[str, object]:
    for index, event in enumerate(_events):
        if event.id == event_id:
            resolved = event.model_copy(update={"status": "resolved"})
            _events[index] = resolved
            return resolved.model_dump(mode="json")
    raise HTTPException(status_code=404, detail="Assistance request not found")


@router.post("/requests/{event_id}/cancel")
async def cancel_assistance_request(event_id: str) -> dict[str, object]:
    for index, event in enumerate(_events):
        if event.id == event_id and event.status == "pending":
            cancelled = event.model_copy(update={"status": "cancelled"})
            _events[index] = cancelled
            return cancelled.model_dump(mode="json")
    raise HTTPException(status_code=404, detail="Pending assistance request not found")


def clear_assistance_events() -> None:
    _events.clear()
