from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.search import SemanticSearchRequest, SemanticSearchResponse
from app.services import semantic as semantic_service

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]


@router.post("/semantic", response_model=SemanticSearchResponse)
def semantic_search(
    payload: SemanticSearchRequest,
    db: DbSession = None,
) -> SemanticSearchResponse:
    return semantic_service.semantic_search(db, payload)