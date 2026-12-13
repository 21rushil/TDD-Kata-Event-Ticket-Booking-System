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


def future_iso(days: int = 5) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def test_organizer_can_create_event():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    response = client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": "EVT-101",
            "name": "Coldplay Live",
            "venue": "DY Patil Stadium",
            "category": "concert",
            "date_time": future_iso(10),
            "ticket_price": 4500.0,
            "seats_available": 100,
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["event_code"] == "EVT-101"
    assert data["seats_available"] == 100


def test_regular_user_cannot_create_event():
    user_headers = get_auth_headers("user@example.com", role="user")
    response = client.post(
        "/api/events",
        headers=user_headers,
        json={
            "event_code": "EVT-102",
            "name": "Tech Summit",
            "venue": "Bangalore",
            "category": "conference",
            "date_time": future_iso(7),
            "ticket_price": 1500.0,
            "seats_available": 50,
        },
    )
    assert response.status_code == 403


def test_duplicate_event_code_rejected():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    payload = {
        "event_code": "EVT-DUP",
        "name": "Event One",
        "venue": "Jaipur",
        "category": "sports",
        "date_time": future_iso(4),
        "ticket_price": 800.0,
        "seats_available": 40,
    }
    client.post("/api/events", headers=organizer_headers, json=payload)
    res = client.post("/api/events", headers=organizer_headers, json=payload)
    assert res.status_code == 400


def test_list_and_search_events():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    user_headers = get_auth_headers("user@example.com", role="user")

    client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": "CON-01",
            "name": "Arijit Singh Concert",
            "venue": "Jaipur Exhibition Center",
            "category": "concert",
            "date_time": future_iso(5),
            "ticket_price": 2500.0,
            "seats_available": 200,
        },
    )
    client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": "CNF-01",
            "name": "AI Developers Conf",
            "venue": "Hyderabad",
            "category": "conference",
            "date_time": future_iso(12),
            "ticket_price": 900.0,
            "seats_available": 150,
        },
    )

    all_res = client.get("/api/events", headers=user_headers)
    assert all_res.status_code == 200
    assert len(all_res.json()) == 2

    search_res = client.get(
        "/api/events/search",
        headers=user_headers,
        params={
            "category": "concert",
            "start_date": future_iso(1),
            "end_date": future_iso(10),
            "min_price": 2000,
            "max_price": 3000,
        },
    )
    assert search_res.status_code == 200
    results = search_res.json()
    assert len(results) == 1
    assert results[0]["event_code"] == "CON-01"


def test_search_excludes_past_events():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    user_headers = get_auth_headers("user@example.com", role="user")
    client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": "OLD-SEARCH",
            "name": "Past Search Result",
            "venue": "Jaipur",
            "category": "conference",
            "date_time": (datetime.now(timezone.utc) - timedelta(days=1)).isoformat(),
            "ticket_price": 500.0,
            "seats_available": 10,
        },
    )

    response = client.get(
        "/api/events/search",
        headers=user_headers,
        params={"name": "Past Search Result"},
    )
    assert response.status_code == 200
    assert response.json() == []


def test_organizer_update_delete_and_add_seats():
    organizer_headers = get_auth_headers("organizer@example.com", role="organizer")
    create_res = client.post(
        "/api/events",
        headers=organizer_headers,
        json={
            "event_code": "THR-01",
            "name": "Hamlet Play",
            "venue": "Mumbai",
            "category": "theatre",
            "date_time": future_iso(8),
            "ticket_price": 1200.0,
            "seats_available": 30,
        },
    )
    event_id = create_res.json()["id"]

    # Add seats
    seats_res = client.post(
        f"/api/events/{event_id}/add-seats",
        headers=organizer_headers,
        json={"seats": 20},
    )
    assert seats_res.status_code == 200
    assert seats_res.json()["seats_available"] == 50

    # Update event
    update_res = client.put(
        f"/api/events/{event_id}",
        headers=organizer_headers,
        json={"ticket_price": 1400.0},
    )
    assert update_res.status_code == 200
    assert update_res.json()["ticket_price"] == 1400.0

    # Delete event
    del_res = client.delete(f"/api/events/{event_id}", headers=organizer_headers)
    assert del_res.status_code == 204
