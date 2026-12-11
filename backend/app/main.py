from fastapi import FastAPI
from .database import Base, engine

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Event Ticket Booking System")


@app.get("/health")
def health_check():
    return {"status": "ok"}
