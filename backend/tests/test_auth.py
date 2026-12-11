from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_register_user_success():
    response = client.post(
        "/api/auth/register",
        json={
            "name": "Rushil Jain",
            "email": "rushil@example.com",
            "password": "StrongPassword123",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "rushil@example.com"
    assert data["role"] == "user"
    assert "password" not in data
    assert "hashed_password" not in data


def test_register_duplicate_email_fails():
    payload = {
        "name": "Rushil Jain",
        "email": "rushil@example.com",
        "password": "StrongPassword123",
    }
    client.post("/api/auth/register", json=payload)
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 400


def test_login_returns_jwt_token():
    client.post(
        "/api/auth/register",
        json={
            "name": "Rushil Jain",
            "email": "rushil@example.com",
            "password": "StrongPassword123",
        },
    )
    response = client.post(
        "/api/auth/login",
        json={"email": "rushil@example.com", "password": "StrongPassword123"},
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
