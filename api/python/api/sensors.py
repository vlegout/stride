"""Normalize FIT placeholders on import and when serializing older rows."""

from typing import Annotated

from pydantic import AfterValidator, PlainSerializer


def heart_rate[T: float](value: T | None) -> T | None:
    # FIT uses 255 for invalid readings and our decoder defaults to zero.
    return value if value is not None and 0 < value < 255 else None


def altitude(value: float | None) -> float | None:
    # After FIT scaling, a missing altitude becomes -500 or an extreme height.
    return value if value is not None and -500 < value < 10000 else None


SummaryHeartRate = Annotated[
    float | None,
    AfterValidator(heart_rate),
    PlainSerializer(heart_rate, return_type=float | None, when_used="json"),
]
HeartRate = Annotated[
    int | None,
    AfterValidator(heart_rate),
    PlainSerializer(heart_rate, return_type=int | None, when_used="json"),
]
Altitude = Annotated[
    float | None, AfterValidator(altitude), PlainSerializer(altitude, when_used="json")
]
