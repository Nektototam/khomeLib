from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.auth import (
    clear_session_cookie,
    get_current_user,
    get_optional_current_user,
    get_session_cookie_value,
    set_session_cookie,
)
from app.core.rate_limit import rate_limit_auth
from app.db import get_db
from app.models.user_account import UserAccount
from app.schemas.auth import (
    AuthSessionResponse,
    LoginRequest,
    RegisterRequest,
    SsoExchangeRequest,
    UserSummary,
)
from app.services import auth as auth_service
from app.services.sso_service import (
    SsoInvalidCodeError,
    SsoNotConfiguredError,
    SsoUpstreamError,
    exchange_code_with_pasparto,
    login_or_provision_sso_user,
)

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[UserAccount, Depends(get_current_user)]


@router.post(
    "/register",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_auth)],
)
def register(
    payload: RegisterRequest,
    response: Response,
    db: DbSession,
) -> AuthSessionResponse:
    try:
        user, session_token = auth_service.register_user(db, payload.username, payload.password)
    except auth_service.RegistrationConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    set_session_cookie(response, session_token)
    return AuthSessionResponse(user=auth_service.to_user_summary(user))


@router.post(
    "/login",
    response_model=AuthSessionResponse,
    dependencies=[Depends(rate_limit_auth)],
)
def login(
    payload: LoginRequest,
    response: Response,
    db: DbSession,
) -> AuthSessionResponse:
    try:
        user, session_token = auth_service.login_user(db, payload.username, payload.password)
    except (auth_service.InvalidCredentialsError, auth_service.InactiveAccountError) as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc

    set_session_cookie(response, session_token)
    return AuthSessionResponse(user=auth_service.to_user_summary(user))


@router.post(
    "/sso/exchange",
    response_model=AuthSessionResponse,
    dependencies=[Depends(rate_limit_auth)],
)
async def sso_exchange(
    payload: SsoExchangeRequest,
    response: Response,
    db: DbSession,
) -> AuthSessionResponse:
    try:
        identity = await exchange_code_with_pasparto(payload.code)
    except SsoNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except SsoInvalidCodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc
    except SsoUpstreamError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    try:
        user, session_token = login_or_provision_sso_user(db, identity)
    except auth_service.InactiveAccountError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc

    set_session_cookie(response, session_token)
    return AuthSessionResponse(user=auth_service.to_user_summary(user))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    db: DbSession,
) -> Response:
    session_token = get_session_cookie_value(request)
    if session_token:
        auth_service.revoke_session_token(db, session_token, reason="logout")

    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(response)
    return response


@router.get("/me", response_model=UserSummary)
def get_me(request: Request, db: DbSession) -> UserSummary | JSONResponse:
    session_token = get_session_cookie_value(request)
    if not session_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    current_user = get_optional_current_user(request, db)
    if current_user is None:
        response = JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": "Authentication required."},
        )
        clear_session_cookie(response)
        return response

    return auth_service.to_user_summary(current_user)
