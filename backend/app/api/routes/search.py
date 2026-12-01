from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.core.rate_limit import rate_limit_search
from app.db import get_db
from app.models.user_account import UserAccount
from app.schemas.search import SemanticSearchRequest, SemanticSearchResponse
from app.services import semantic as semantic_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]


@router.post(
    "/semantic",
    response_model=SemanticSearchResponse,
    dependencies=[Depends(rate_limit_search)],
)
def semantic_search(
    payload: SemanticSearchRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> SemanticSearchResponse:
    return semantic_service.semantic_search(db, payload)