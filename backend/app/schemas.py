from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, Field


class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    request_organizer: bool = False


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    role: str
    organizer_status: str
    is_blocked: bool

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class EventCreate(BaseModel):
    event_code: str
    name: str
    venue: str
    category: str
    date_time: datetime
    ticket_price: float = Field(..., ge=0)
    seats_available: int = Field(..., ge=0)


class EventUpdate(BaseModel):
    event_code: Optional[str] = None
    name: Optional[str] = None
    venue: Optional[str] = None
    category: Optional[str] = None
    date_time: Optional[datetime] = None
    ticket_price: Optional[float] = Field(default=None, ge=0)
    seats_available: Optional[int] = Field(default=None, ge=0)


class AddSeatsRequest(BaseModel):
    seats: int = Field(..., gt=0)


class EventResponse(BaseModel):
    id: int
    event_code: str
    name: str
    venue: str
    category: str
    date_time: datetime
    ticket_price: float
    seats_available: int

    model_config = {"from_attributes": True}


class BookingCreate(BaseModel):
    tickets: int = Field(..., ge=1)


class BookingResponse(BaseModel):
    id: int
    user_id: int
    event_id: int
    tickets: int
    total_price: float
    status: str
    booked_at: datetime
    event: Optional[EventResponse] = None

    model_config = {"from_attributes": True}
