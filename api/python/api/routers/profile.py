from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query

from api.dependencies import (
    get_current_user_id,
    get_profile_service_dependency,
    get_timezone,
)
from api.model import Profile, Sport, TrainingDay
from api.services.profile import ProfileService

router = APIRouter()


@router.get("/profile/", response_model=Profile)
def read_profile(
    user_id: str = Depends(get_current_user_id),
    tz: ZoneInfo | None = Depends(get_timezone),
    profile_service: ProfileService = Depends(get_profile_service_dependency),
):
    return profile_service.get_user_profile(user_id, tz=tz)


@router.get("/profile/consistency/")
def read_training_days(
    year: int = Query(ge=1, le=9998),
    sport: Sport | None = None,
    user_id: str = Depends(get_current_user_id),
    tz: ZoneInfo | None = Depends(get_timezone),
    profile_service: ProfileService = Depends(get_profile_service_dependency),
) -> list[TrainingDay]:
    return profile_service.training_days(user_id, year, tz or ZoneInfo("UTC"), sport)
