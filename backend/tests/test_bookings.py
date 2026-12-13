from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from app.main import app
from tests.conftest import promote_test_user

client = TestClient(app)


def get_auth_headers(email: str, role: str = "user") -> dict:
    client.post(
        "/api/auth/register",
        json={
            "name": f"Test {role.capitalize()}",
            "email": email,
            "password": "Password123",
        },
    )
    if role in ("organizer", "admin"):
        promote_test_user(email, role)
    res = client.post(
        "/api/auth/login",
        json={"email": email, "password": "Password123"},
    )
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def create_sample_event(organizer_headers: dict, seats: int = 10, days_ahead: int = 5) -> dict:
    dt = (datetime.now(timezone.utc) + timedelta(days=days_ahead)).isoformat()
    res = client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": f"BK-{days_ahead}-{seats}",
            "name": "Standup Comedy Night",
            "venue": "Jaipur Auditorium",
            "category": "comedy",
            "date_time": dt,
            "ticket_price": 500.0,
            "seats_available": seats,
        },
    )
    return res.json()


def test_book_tickets_success_and_decrements_seats():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    user_headers = get_auth_headers("buyer@example.com", role="user")
    event = create_sample_event(organizer_headers, seats=10)

    book_res = client.post(
        f"/api/events/{event['id']}/book",
        headers=user_headers,
        json={"tickets": 3},
    )
    assert book_res.status_code == 201
    booking = book_res.json()
    assert booking["tickets"] == 3
    assert booking["total_price"] == 1500.0
    assert booking["status"] == "confirmed"

    events_res = client.get("/api/events", headers=user_headers)
    updated_event = next(e for e in events_res.json() if e["id"] == event["id"])
    assert updated_event["seats_available"] == 7


def test_cannot_book_more_seats_than_available():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    user_headers = get_auth_headers("buyer@example.com", role="user")
    event = create_sample_event(organizer_headers, seats=2)

    book_res = client.post(
        f"/api/events/{event['id']}/book",
        headers=user_headers,
        json={"tickets": 5},
    )
    assert book_res.status_code == 400


def test_organizer_cannot_book_tickets():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    event = create_sample_event(organizer_headers, seats=10)

    response = client.post(
        f"/api/events/{event['id']}/book",
        headers=organizer_headers,
        json={"tickets": 1},
    )
    assert response.status_code == 403


def test_list_user_bookings_and_cancel_restores_seats():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    user_headers = get_auth_headers("buyer@example.com", role="user")
    other_headers = get_auth_headers("other@example.com", role="user")
    event = create_sample_event(organizer_headers, seats=10)

    book_res = client.post(
        f"/api/events/{event['id']}/book",
        headers=user_headers,
        json={"tickets": 4},
    )
    booking_id = book_res.json()["id"]

    # Buyer sees their booking at /api/bookings/me
    list_res = client.get("/api/bookings/me", headers=user_headers)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    # Another user cannot cancel buyer's booking
    forbid_res = client.post(f"/api/bookings/{booking_id}/cancel", headers=other_headers)
    assert forbid_res.status_code == 403

    # Buyer cancels booking and seats are restored from 6 back to 10
    cancel_res = client.post(f"/api/bookings/{booking_id}/cancel", headers=user_headers)
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"

    events_res = client.get("/api/events", headers=user_headers)
    updated_event = next(e for e in events_res.json() if e["id"] == event["id"])
    assert updated_event["seats_available"] == 10
def test_list_events_include_expired():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    past_dt = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
    future_dt = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

    client.post(
        "/api/events",
        json={
            "event_code": "PAST-99",
            "name": "Past Meetup",
            "venue": "Jaipur Hub",
            "category": "conference",
            "date_time": past_dt,
            "ticket_price": 100,
            "seats_available": 20,
        },
        headers=organizer_headers,
    )
    client.post(
        "/api/events",
        json={
            "event_code": "FUT-99",
            "name": "Future Concert",
            "venue": "JECC",
            "category": "concert",
            "date_time": future_dt,
            "ticket_price": 500,
            "seats_available": 50,
        },
        headers=organizer_headers,
    )

    res = client.get("/api/events?include_expired=true", headers=organizer_headers)
    assert res.status_code == 200
    codes = [e["event_code"] for e in res.json()]
    assert "PAST-99" in codes
    assert "FUT-99" in codes
