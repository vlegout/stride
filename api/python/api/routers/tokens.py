import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, col, select

from api.auth import generate_api_token, hash_api_token
from api.dependencies import get_current_user_id, get_session
from api.model import ApiToken, ApiTokenCreate, ApiTokenCreated, ApiTokenPublic

router = APIRouter()


@router.get("/tokens/", response_model=list[ApiTokenPublic])
def read_tokens(
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    return session.exec(
        select(ApiToken)
        .where(ApiToken.user_id == user_id)
        .order_by(col(ApiToken.created_at).desc())
    ).all()


@router.post(
    "/tokens/", response_model=ApiTokenCreated, status_code=status.HTTP_201_CREATED
)
def create_token(
    token_create: ApiTokenCreate,
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    token = generate_api_token()
    api_token = ApiToken(
        name=token_create.name.strip(),
        prefix=token[:12],
        user_id=user_id,
        token_hash=hash_api_token(token),
    )
    session.add(api_token)
    session.commit()
    session.refresh(api_token)
    return ApiTokenCreated(**api_token.model_dump(), token=token)


@router.delete("/tokens/{token_id}/", status_code=status.HTTP_204_NO_CONTENT)
def delete_token(
    token_id: uuid.UUID,
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    api_token = session.get(ApiToken, token_id)
    if api_token is None or api_token.user_id != user_id:
        raise HTTPException(status_code=404, detail="Token not found")
    session.delete(api_token)
    session.commit()
