from uuid import uuid4

from fastapi.testclient import TestClient

from app.device_events import (
    RfidTagDetected,
    RfidTagLost,
    _seen_event_ids,
    connections,
    publish_demo_event,
)
from app.main import app

client = TestClient(app)


def event(event_type: str = "rfid.tag_detected", **overrides: object) -> dict[str, object]:
    return {
        "event_type": event_type,
        "event_id": str(uuid4()),
        "reader_id": "demo-reader-01",
        "tag_id": "DEMO-TAG-LINEN-OAT-M",
        "occurred_at": "2026-12-22T12:00:00Z",
        **overrides,
    }


def test_detected_and_lost_events_validate_as_discriminated_contract() -> None:
    detected = RfidTagDetected.model_validate(event())
    lost = RfidTagLost.model_validate(event("rfid.tag_lost"))
    assert detected.event_type == "rfid.tag_detected"
    assert lost.event_type == "rfid.tag_lost"
    assert detected.occurred_at.tzinfo is not None


def test_invalid_payload_types_identifiers_and_timestamps_are_rejected() -> None:
    for payload in (
        event("rfid.unknown"),
        event(reader_id="  "),
        event(tag_id=""),
        event(event_id=""),
        event(occurred_at="2026-12-22T12:00:00"),
        event(extra="forbidden"),
    ):
        response = client.post("/api/dev/rfid/events", json=payload)
        assert response.status_code == 422


def test_simulator_is_disabled_by_default(monkeypatch) -> None:
    monkeypatch.delenv("SMARTFIT_ENABLE_RFID_SIMULATOR", raising=False)
    assert client.post("/api/dev/rfid/events", json=event()).status_code == 404


def test_duplicate_event_id_is_idempotent(monkeypatch) -> None:
    monkeypatch.setenv("SMARTFIT_ENABLE_RFID_SIMULATOR", "true")
    payload = event()
    _seen_event_ids.pop(payload["event_id"], None)
    first = client.post("/api/dev/rfid/events", json=payload)
    second = client.post("/api/dev/rfid/events", json=payload)
    assert first.json() == {"accepted": True, "duplicate": False}
    assert second.json() == {"accepted": True, "duplicate": True}


def test_websocket_connect_and_disconnect_cleanup() -> None:
    with client.websocket_connect("/api/ws/mirror"):
        assert connections.active is not None
    assert connections.active is None


def test_simulator_event_is_delivered_to_active_mirror(monkeypatch) -> None:
    class FakeSocket:
        sent: list[dict[str, object]] = []

        async def send_json(self, payload: dict[str, object]) -> None:
            self.sent.append(payload)

    import asyncio

    monkeypatch.setenv("SMARTFIT_ENABLE_RFID_SIMULATOR", "true")
    socket = FakeSocket()
    connections.active = socket  # type: ignore[assignment]
    try:
        validated = RfidTagDetected.model_validate(event())
        assert asyncio.run(publish_demo_event(validated)) == {"accepted": True, "duplicate": False}
        assert socket.sent[0]["event_type"] == "rfid.tag_detected"
        assert socket.sent[0]["tag_id"] == "DEMO-TAG-LINEN-OAT-M"
    finally:
        connections.active = None
