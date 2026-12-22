"""Vendor-neutral RFID events and the local single-mirror WebSocket gateway."""

from __future__ import annotations

import os
from collections import OrderedDict
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr, field_validator


class RfidEventBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    event_id: Annotated[StrictStr, Field(min_length=1, max_length=120)]
    reader_id: Annotated[StrictStr, Field(min_length=1, max_length=120)]
    tag_id: Annotated[StrictStr, Field(min_length=1, max_length=160)]
    sequence: Annotated[StrictInt, Field(gt=0, le=9_007_199_254_740_991)]
    occurred_at: datetime

    @field_validator("event_id", "reader_id", "tag_id")
    @classmethod
    def identifiers_are_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("identifier must not be blank")
        return value

    @field_validator("occurred_at", mode="before")
    @classmethod
    def timestamp_must_be_utc(cls, value: object) -> datetime:
        if not isinstance(value, str):
            raise ValueError("occurred_at must be an ISO 8601 string")
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as error:
            raise ValueError("occurred_at must be an ISO 8601 string") from error
        value = parsed
        if value.tzinfo is None or value.utcoffset() != UTC.utcoffset(value):
            raise ValueError("occurred_at must include a UTC offset")
        return value.astimezone(UTC)


class RfidTagDetected(RfidEventBase):
    event_type: Literal["rfid.tag_detected"]


class RfidTagLost(RfidEventBase):
    event_type: Literal["rfid.tag_lost"]


RfidEvent = Annotated[RfidTagDetected | RfidTagLost, Field(discriminator="event_type")]


def simulator_enabled() -> bool:
    return os.getenv("SMARTFIT_ENABLE_RFID_SIMULATOR", "false").lower() in {"1", "true", "yes"}


class MirrorConnections:
    """Broadcast validated events to the one active local demo mirror."""

    def __init__(self) -> None:
        self.active: WebSocket | None = None

    async def connect(self, websocket: WebSocket) -> bool:
        if self.active is not None:
            await websocket.close(code=1013, reason="The local demo mirror is already connected")
            return False
        await websocket.accept()
        self.active = websocket
        return True

    def disconnect(self, websocket: WebSocket) -> None:
        if self.active is websocket:
            self.active = None

    async def publish(self, event: BaseModel) -> bool:
        if self.active is None:
            return False
        try:
            await self.active.send_json(event.model_dump(mode="json"))
            return True
        except (RuntimeError, WebSocketDisconnect):
            self.active = None
            return False


connections = MirrorConnections()
router = APIRouter()
_seen_event_ids: OrderedDict[str, None] = OrderedDict()
_latest_sequence_by_reader: dict[str, int] = {}
_EVENT_ID_CACHE_SIZE = 512


@router.websocket("/api/ws/mirror")
async def mirror_events(websocket: WebSocket) -> None:
    connected = await connections.connect(websocket)
    if not connected:
        return
    try:
        while True:
            # The mirror is a subscriber. Ignore client frames rather than accepting
            # an alternate, unvalidated event ingress path.
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        connections.disconnect(websocket)


@router.post("/api/dev/rfid/events")
async def publish_demo_event(event: RfidEvent) -> dict[str, bool]:
    if not simulator_enabled():
        raise HTTPException(status_code=404, detail="RFID simulator is disabled")
    if event.event_id in _seen_event_ids:
        return {"accepted": True, "duplicate": True, "stale": False}
    _seen_event_ids[event.event_id] = None
    if len(_seen_event_ids) > _EVENT_ID_CACHE_SIZE:
        _seen_event_ids.popitem(last=False)
    last_sequence = _latest_sequence_by_reader.get(event.reader_id, 0)
    if event.sequence <= last_sequence:
        return {"accepted": False, "duplicate": False, "stale": True}
    _latest_sequence_by_reader[event.reader_id] = event.sequence
    await connections.publish(event)
    return {"accepted": True, "duplicate": False, "stale": False}
