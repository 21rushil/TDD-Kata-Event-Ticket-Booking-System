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


def test_cannot_book_past_event():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    user_headers = get_auth_headers("user@example.com", role="user")

    past_dt = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
    ev_res = client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": "PAST-01",
            "name": "Yesterday Concert",
            "venue": "Jaipur",
            "category": "concert",
            "date_time": past_dt,
            "ticket_price": 1000.0,
            "seats_available": 50,
        },
    )
    event_id = ev_res.json()["id"]

    book_res = client.post(
        f"/api/events/{event_id}/book",
        headers=user_headers,
        json={"tickets": 1},
    )
    assert book_res.status_code == 400
    assert "past" in book_res.json()["detail"].lower()


def test_double_cancellation_rejected_and_does_not_inflate_seats():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    user_headers = get_auth_headers("user@example.com", role="user")

    future_dt = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
    ev_res = client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": "DBL-01",
            "name": "Jazz Night",
            "venue": "Delhi",
            "category": "concert",
            "date_time": future_dt,
            "ticket_price": 600.0,
            "seats_available": 10,
        },
    )
    event_id = ev_res.json()["id"]

    book_res = client.post(
        f"/api/events/{event_id}/book",
        headers=user_headers,
        json={"tickets": 2},
    )
    booking_id = book_res.json()["id"]

    first_cancel = client.post(f"/api/bookings/{booking_id}/cancel", headers=user_headers)
    assert first_cancel.status_code == 200

    second_cancel = client.post(f"/api/bookings/{booking_id}/cancel", headers=user_headers)
    assert second_cancel.status_code == 400

    event_detail = client.get(f"/api/events/{event_id}", headers=user_headers)
    assert event_detail.status_code == 200
    assert event_detail.json()["seats_available"] == 10


def test_cannot_cancel_booking_after_event_starts():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    user_headers = get_auth_headers("user@example.com", role="user")

    soon_dt = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    ev_res = client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": "START-01",
            "name": "Morning Talk",
            "venue": "Mumbai",
            "category": "conference",
            "date_time": soon_dt,
            "ticket_price": 300.0,
            "seats_available": 15,
        },
    )
    event_id = ev_res.json()["id"]

    book_res = client.post(
        f"/api/events/{event_id}/book",
        headers=user_headers,
        json={"tickets": 1},
    )
    booking_id = book_res.json()["id"]

    # Simulate event time having passed
    past_dt = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    client.put(
        f"/api/events/{event_id}",
        headers=organizer_headers,
        json={"date_time": past_dt},
    )

    cancel_res = client.post(f"/api/bookings/{booking_id}/cancel", headers=user_headers)
    assert cancel_res.status_code == 400
    assert "started" in cancel_res.json()["detail"].lower()


def test_get_single_event_and_admin_all_bookings():
    admin_headers = get_auth_headers("admin@example.com", role="admin")
    user_headers = get_auth_headers("user@example.com", role="user")

    future_dt = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
    ev_res = client.post(
        "/api/events",
        headers=admin_headers,
        json={
            "event_code": "ADM-VIEW",
            "name": "Tech Expo",
            "venue": "Pune",
            "category": "conference",
            "date_time": future_dt,
            "ticket_price": 750.0,
            "seats_available": 25,
        },
    )
    event_id = ev_res.json()["id"]

    client.post(
        f"/api/events/{event_id}/book",
        headers=user_headers,
        json={"tickets": 3},
    )

    forbid = client.get("/api/admin/bookings", headers=user_headers)
    assert forbid.status_code == 403

    all_bookings = client.get("/api/admin/bookings", headers=admin_headers)
    assert all_bookings.status_code == 200
    assert len(all_bookings.json()) == 1
    assert all_bookings.json()[0]["tickets"] == 3
