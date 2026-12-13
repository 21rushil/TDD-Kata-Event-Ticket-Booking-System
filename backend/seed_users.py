
import os
from datetime import datetime, timedelta, timezone

from app.database import Base, SessionLocal, engine, migrate_user_schema
from app.models import Event, User
from app.security import hash_password


SEED_PASSWORD = os.getenv("SEED_ACCOUNT_PASSWORD", "Password123!")
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD")
ADMIN_NAME = os.getenv("ADMIN_NAME", "EventPass Administrator")

ACCOUNTS = [
    # 5 Users (Attendees)
    ("Aarav Sharma", "aarav.sharma@gmail.com", "user"),
    ("Priya Nair", "priya.nair@gmail.com", "user"),
    ("Rohan Verma", "rohan.verma@gmail.com", "user"),
    ("Ananya Gupta", "ananya.gupta@gmail.com", "user"),
    ("Kabir Mehta", "kabir.mehta@gmail.com", "user"),
    # 5 Organizers
    ("Vikramaditya Rathore", "vikram.rathore@gmail.com", "organizer"),
    ("Meera Krishnan", "meera.krishnan@gmail.com", "organizer"),
    ("Siddharth Malhotra", "siddharth.malhotra@gmail.com", "organizer"),
    ("Nandini Joshi", "nandini.joshi@gmail.com", "organizer"),
    ("Devansh Kulkarni", "devansh.kulkarni@gmail.com", "organizer"),
]



def seed_all():
    if not SEED_PASSWORD:
        raise ValueError("SEED_ACCOUNT_PASSWORD must not be empty")
    if bool(ADMIN_EMAIL) != bool(ADMIN_PASSWORD):
        raise ValueError("Set both ADMIN_EMAIL and ADMIN_PASSWORD to seed an admin")
    if ADMIN_PASSWORD and len(ADMIN_PASSWORD) < 12:
        raise ValueError("ADMIN_PASSWORD must be at least 12 characters")

    Base.metadata.create_all(bind=engine)
    migrate_user_schema()
    db = SessionLocal()
    created_users = 0
    created_events = 0
    created_admin = False

    try:
        for name, email, role in ACCOUNTS:
            user = db.query(User).filter(User.email == email).first()
            if user is None:
                db.add(
                    User(
                        name=name,
                        email=email,
                        hashed_password=hash_password(SEED_PASSWORD),
                        role=role,
                        organizer_status="approved" if role == "organizer" else "none",
                    )
                )
                created_users += 1
            else:
                user.name = name
                user.role = role
                user.organizer_status = "approved" if role == "organizer" else "none"
                user.hashed_password = hash_password(SEED_PASSWORD)

        if ADMIN_EMAIL and ADMIN_PASSWORD:
            admin = db.query(User).filter(User.email == ADMIN_EMAIL).first()
            if admin is None:
                admin = User(
                    name=ADMIN_NAME,
                    email=ADMIN_EMAIL,
                    hashed_password=hash_password(ADMIN_PASSWORD),
                    role="admin",
                    organizer_status="approved",
                )
                db.add(admin)
                created_admin = True
            else:
                admin.name = ADMIN_NAME
                admin.role = "admin"
                admin.organizer_status = "approved"
                admin.hashed_password = hash_password(ADMIN_PASSWORD)

        now = datetime.now(timezone.utc).replace(tzinfo=None)
        sample_events = [
            {
                "event_code": "JPR-CON-01",
                "name": "Jaipur Indie Music Night",
                "venue": "Birla Auditorium, Jaipur",
                "category": "concert",
                "date_time": now + timedelta(days=7),
                "ticket_price": 799.0,
                "seats_available": 45,
            },
            {
                "event_code": "JPR-TECH-02",
                "name": "Full-Stack & AI Summit 2026",
                "venue": "JECC Sitapura, Jaipur",
                "category": "conference",
                "date_time": now + timedelta(days=14),
                "ticket_price": 1200.0,
                "seats_available": 100,
            },
            {
                "event_code": "JPR-COM-03",
                "name": "Saturday Standup Special (Sold Out)",
                "venue": "Clarks Amer, Jaipur",
                "category": "comedy",
                "date_time": now + timedelta(days=3),
                "ticket_price": 499.0,
                "seats_available": 0,
            },
            {
                "event_code": "JPR-EXP-04",
                "name": "Winter Tech Hackathon (Completed)",
                "venue": "MNIT Incubation Center, Jaipur",
                "category": "conference",
                "date_time": now - timedelta(days=3),
                "ticket_price": 300.0,
                "seats_available": 12,
            },
        ]

        for ev in sample_events:
            existing_event = (
                db.query(Event).filter(Event.event_code == ev["event_code"]).first()
            )
            if existing_event is None:
                db.add(Event(**ev))
                created_events += 1

        db.commit()
        print(
            f"Seeded {created_users} new accounts ({len(ACCOUNTS) - created_users} already existed) "
            f"and {created_events} new events."
        )
        if ADMIN_EMAIL:
            print(f"Admin account {'created' if created_admin else 'updated'}: {ADMIN_EMAIL}")
        else:
            print("No admin configured; set ADMIN_EMAIL and ADMIN_PASSWORD to provision one.")
        print(f"  User login:      {ACCOUNTS[0][1]} / {SEED_PASSWORD}")
        print(f"  Organizer login: {ACCOUNTS[5][1]} / {SEED_PASSWORD}")
    finally:
        db.close()


if __name__ == "__main__":
    seed_all()
