# Event Ticket Booking System (TDD Kata)

A full-stack Event Ticket Booking System built using **Test-Driven Development (Red-Green-Refactor)** with **FastAPI**, **SQLAlchemy**, **SQLite**, **React**, and **Tailwind CSS**.

## Tech Stack
- **Backend:** Python, FastAPI, SQLAlchemy, SQLite, JWT (`python-jose`, `passlib`), Pytest
- **Frontend:** React 18, Vite, Tailwind CSS, Vitest, React Testing Library

## Setup & Running Locally

### 1. Backend API
```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload
```

### Production JWT secret
Set a strong `JWT_SECRET_KEY` before starting the API in production. The API
refuses to start with `APP_ENV=production` if the key is missing.

Windows PowerShell:
```powershell
$env:JWT_SECRET_KEY = "<use-a-long-random-secret>"
$env:APP_ENV = "production"
uvicorn app.main:app
```

### Seed accounts and provision the first admin
Organizer access requested during signup stays pending until an administrator
approves it. To create the first admin, set credentials in PowerShell and run
the seed script from `backend`. Use a unique password of at least 12 characters:

```powershell
cd backend
$env:ADMIN_EMAIL = "admin@yourdomain.com"
$env:ADMIN_PASSWORD = "<your-unique-password>"
$env:ADMIN_NAME = "EventPass Administrator"
python seed_users.py
```

The seed script also creates five demo attendees and five approved organizers.
Their default password is `Password123!`; set `SEED_ACCOUNT_PASSWORD` before
running the script if you want to use another password.
