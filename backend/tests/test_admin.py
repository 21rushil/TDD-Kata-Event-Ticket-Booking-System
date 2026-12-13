from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import promote_test_user

client = TestClient(app)


def register_user(email: str, request_organizer: bool = False):
    return client.post(
        "/api/auth/register",
        json={
            "name": email.split("@")[0].replace(".", " ").title(),
            "email": email,
            "password": "StrongPassword123",
            "request_organizer": request_organizer,
        },
    )


def login_headers(email: str) -> dict:
    response = client.post(
        "/api/auth/login",
        json={"email": email, "password": "StrongPassword123"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def create_admin(email: str = "admin@example.com") -> dict:
    assert register_user(email).status_code == 201
    promote_test_user(email, "admin")
    return login_headers(email)


def test_admin_approves_organizer_request():
    applicant_email = "applicant@example.com"
    response = register_user(applicant_email, request_organizer=True)
    applicant = response.json()
    assert applicant["role"] == "user"
    assert applicant["organizer_status"] == "pending"

    attendee_headers = login_headers(applicant_email)
    admin_headers = create_admin()
    assert client.get("/api/admin/users", headers=attendee_headers).status_code == 403

    approval = client.post(
        f"/api/admin/users/{applicant['id']}/approve-organizer",
        headers=admin_headers,
    )
    assert approval.status_code == 200
    assert approval.json()["role"] == "organizer"
    assert approval.json()["organizer_status"] == "approved"

    event = client.post(
        "/api/events",
        headers=login_headers(applicant_email),
        json={
            "event_code": "APPROVED-ORG",
            "name": "Approved Organizer Event",
            "venue": "Jaipur",
            "category": "concert",
            "date_time": (datetime.now(timezone.utc) + timedelta(days=4)).isoformat(),
            "ticket_price": 500,
            "seats_available": 10,
        },
    )
    assert event.status_code == 201


def test_admin_can_block_and_unblock_user_sessions():
    email = "blocked@example.com"
    registration = register_user(email)
    user_headers = login_headers(email)
    admin_headers = create_admin()

    blocked = client.post(
        f"/api/admin/users/{registration.json()['id']}/block",
        headers=admin_headers,
    )
    assert blocked.status_code == 200
    assert blocked.json()["is_blocked"] is True
    assert client.get("/api/events", headers=user_headers).status_code == 401
    assert (
        client.post(
            "/api/auth/login",
            json={"email": email, "password": "StrongPassword123"},
        ).status_code
        == 403
    )

    unblocked = client.post(
        f"/api/admin/users/{registration.json()['id']}/unblock",
        headers=admin_headers,
    )
    assert unblocked.status_code == 200
    assert unblocked.json()["is_blocked"] is False
    assert client.get("/api/events", headers=user_headers).status_code == 200


def test_admin_has_attendee_and_organizer_access():
    admin_headers = create_admin()
    event = client.post(
        "/api/events",
        headers=admin_headers,
        json={
            "event_code": "ADMIN-BOTH-ROLES",
            "name": "Admin Event",
            "venue": "Jaipur",
            "category": "conference",
            "date_time": (datetime.now(timezone.utc) + timedelta(days=6)).isoformat(),
            "ticket_price": 600,
            "seats_available": 8,
        },
    )
    assert event.status_code == 201

    booking = client.post(
        f"/api/events/{event.json()['id']}/book",
        headers=admin_headers,
        json={"tickets": 2},
    )
    assert booking.status_code == 201
    assert client.get("/api/bookings/me", headers=admin_headers).json()[0]["tickets"] == 2
    assert client.get("/api/admin/users", headers=admin_headers).status_code == 200


def test_admin_can_block_other_admin_but_not_self():
    first_admin = create_admin("first.admin@example.com")
    second_admin = create_admin("second.admin@example.com")

    accounts = client.get("/api/admin/users", headers=first_admin).json()
    second_id = next(
        account["id"]
        for account in accounts
        if account["email"] == "second.admin@example.com"
    )
    first_id = next(
        account["id"]
        for account in accounts
        if account["email"] == "first.admin@example.com"
    )
    blocked = client.post(
        f"/api/admin/users/{second_id}/block",
        headers=first_admin,
    )
    assert blocked.status_code == 200
    assert blocked.json()["is_blocked"] is True
    assert client.get("/api/events", headers=second_admin).status_code == 401

    self_block = client.post(
        f"/api/admin/users/{first_id}/block",
        headers=first_admin,
    )
    assert self_block.status_code == 400

    unblocked = client.post(
        f"/api/admin/users/{second_id}/unblock",
        headers=first_admin,
    )
    assert unblocked.status_code == 200
    assert unblocked.json()["is_blocked"] is False
