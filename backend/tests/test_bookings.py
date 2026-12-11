from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def get_auth_headers(email: str, role: str = "user") -> dict:
    client.post(
        "/api/auth/register",
        json={
            "name": f"Test {role.capitalize()}",
            "email": email,
            "password": "Password123",
            "role": role,
        },
    )
    res = client.post(
        "/api/auth/login",
        json={"email": email, "password": "Password123"},
    )
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def create_sample_event(admin_headers: dict, seats: int = 10, days_ahead: int = 5) -> dict:
    dt = (datetime.now(timezone.utc) + timedelta(days=days_ahead)).isoformat()
    res = client.post(
        "/api/events",
        headers=admin_headers,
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
    admin_headers = get_auth_headers("admin@example.com", role="admin")
    user_headers = get_auth_headers("buyer@example.com", role="user")
    event = create_sample_event(admin_headers, seats=10)

    book_res = client.post(
        f"/api/events/{event['id']}/book",
        headers=user_headers,
        json={"seats": 3},
    )
    assert book_res.status_code == 201
    booking = book_res.json()
    assert booking["seats_booked"] == 3
    assert booking["total_price"] == 1500.0
    assert booking["status"] == "confirmed"

    # Verify available seats dropped from 10 to 7
    events_res = client.get("/api/events", headers=user_headers)
    updated_event = next(e for e in events_res.json() if e["id"] == event["id"])
    assert updated_event["seats_available"] == 7


def test_cannot_book_more_seats_than_available():
    admin_headers = get_auth_headers("admin@example.com", role="admin")
    user_headers = get_auth_headers("buyer@example.com", role="user")
    event = create_sample_event(admin_headers, seats=2)

    book_res = client.post(
        f"/api/events/{event['id']}/book",
        headers=user_headers,
        json={"seats": 5},
    )
    assert book_res.status_code == 400


def test_list_user_bookings_and_cancel_restores_seats():
    admin_headers = get_auth_headers("admin@example.com", role="admin")
    user_headers = get_auth_headers("buyer@example.com", role="user")
    other_headers = get_auth_headers("other@example.com", role="user")
    event = create_sample_event(admin_headers, seats=10)

    book_res = client.post(
        f"/api/events/{event['id']}/book",
        headers=user_headers,
        json={"seats": 4},
    )
    booking_id = book_res.json()["id"]

    # Buyer sees their booking
    list_res = client.get("/api/bookings", headers=user_headers)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    # Another user cannot cancel buyer's booking
    forbid_res = client.delete(f"/api/bookings/{booking_id}", headers=other_headers)
    assert forbid_res.status_code == 403

    # Buyer cancels booking and seats are restored from 6 back to 10
    cancel_res = client.delete(f"/api/bookings/{booking_id}", headers=user_headers)
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"

    events_res = client.get("/api/events", headers=user_headers)
    updated_event = next(e for e in events_res.json() if e["id"] == event["id"])
    assert updated_event["seats_available"] == 10
