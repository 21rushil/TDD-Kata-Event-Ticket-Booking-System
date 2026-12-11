from fastapi import FastAPI
from .database import Base, engine
from .routers import auth, events

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Event Ticket Booking System")

app.include_router(auth.router)
app.include_router(events.router)


@app.get("/health")
def health_check():
    return {"status": "ok"}
