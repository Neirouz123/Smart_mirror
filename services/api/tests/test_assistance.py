import pytest
from fastapi.testclient import TestClient

from app.assistance import clear_assistance_events
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_assistance_events():
    clear_assistance_events()
    yield
    clear_assistance_events()


def test_assistance_request_is_visible_to_staff_and_has_no_duplicate_pending_event() -> None:
    first = client.post("/api/dev/assistance/requests", json={"session_id": "fit-demo-1"})
    second = client.post("/api/dev/assistance/requests", json={"session_id": "fit-demo-1"})

    assert first.status_code == second.status_code == 200
    assert first.json()["duplicate"] is False
    assert second.json()["duplicate"] is True
    event = first.json()["event"]
    assert event["session_id"] == "fit-demo-1"
    assert event["status"] == "pending"
    assert event["created_at"].endswith(("Z", "+00:00"))
    assert client.get("/api/dev/assistance/requests").json() == [event]


def test_staff_can_resolve_assistance_request() -> None:
    response = client.post("/api/dev/assistance/requests", json={"session_id": "fit-demo-2"})
    event = response.json()["event"]
    resolved = client.post(f"/api/dev/assistance/requests/{event['id']}/resolve")

    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"
    assert client.post("/api/dev/assistance/requests/missing/resolve").status_code == 404


def test_invalid_or_blank_session_ids_are_rejected() -> None:
    assert client.post("/api/dev/assistance/requests", json={"session_id": " "}).status_code == 422
    invalid = client.post(
        "/api/dev/assistance/requests", json={"session_id": "valid", "name": "No PII"}
    )
    assert invalid.status_code == 422
