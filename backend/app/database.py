from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import URL
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_PATH = Path(__file__).resolve().parents[1] / "events.db"
SQLALCHEMY_DATABASE_URL = URL.create("sqlite", database=str(DATABASE_PATH))

engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def migrate_user_schema():
    with engine.begin() as connection:
        columns = {column["name"] for column in inspect(connection).get_columns("users")}
        if "organizer_status" not in columns:
            connection.execute(
                text(
                    "ALTER TABLE users ADD COLUMN organizer_status "
                    "VARCHAR NOT NULL DEFAULT 'none'"
                )
            )
        if "is_blocked" not in columns:
            connection.execute(
                text("ALTER TABLE users ADD COLUMN is_blocked BOOLEAN NOT NULL DEFAULT 0")
            )
        connection.execute(
            text(
                "UPDATE users SET organizer_status = 'approved' "
                "WHERE role IN ('organizer', 'admin') AND organizer_status = 'none'"
            )
        )


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
