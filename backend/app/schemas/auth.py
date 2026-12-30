from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=8, max_length=128)


class SsoExchangeRequest(BaseModel):
    code: str = Field(min_length=16, max_length=256)


class UserSummary(BaseModel):
    id: UUID
    username: str
    is_admin: bool
    is_active: bool
    last_login_at: datetime | None = None


class AuthSessionResponse(BaseModel):
    user: UserSummary
