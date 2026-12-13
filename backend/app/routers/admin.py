from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..dependencies import require_admin
from ..models import User
from ..schemas import UserResponse

router = APIRouter(prefix="/api/admin", tags=["Administration"])


def get_target_user(user_id: int, db: Session) -> User:
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
    return user


@router.get("/users", response_model=List[UserResponse])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    return db.query(User).order_by(User.id.asc()).all()


@router.post("/users/{user_id}/approve-organizer", response_model=UserResponse)
def approve_organizer(
    user_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    user = get_target_user(user_id, db)
    if user.organizer_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No pending organizer request for this account",
        )
    if user.is_blocked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Blocked accounts cannot be approved",
        )

    user.role = "organizer"
    user.organizer_status = "approved"
    db.commit()
    db.refresh(user)
    return user


@router.post("/users/{user_id}/reject-organizer", response_model=UserResponse)
def reject_organizer(
    user_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    user = get_target_user(user_id, db)
    if user.organizer_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No pending organizer request for this account",
        )

    user.organizer_status = "rejected"
    db.commit()
    db.refresh(user)
    return user


@router.post("/users/{user_id}/block", response_model=UserResponse)
def block_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    user = get_target_user(user_id, db)
    if user.id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot block their own account",
        )
    if user.role == "admin" and not user.is_blocked:
        active_admins = (
            db.query(User)
            .filter(User.role == "admin", User.is_blocked.is_(False))
            .count()
        )
        if active_admins <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot block the last active administrator",
            )

    user.is_blocked = True
    db.commit()
    db.refresh(user)
    return user


@router.post("/users/{user_id}/unblock", response_model=UserResponse)
def unblock_user(
    user_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    user = get_target_user(user_id, db)
    user.is_blocked = False
    db.commit()
    db.refresh(user)
    return user
