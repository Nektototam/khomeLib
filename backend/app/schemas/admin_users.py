from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.schemas.auth import UserSummary


class UpdateAdminUserRequest(BaseModel):
    is_active: bool | None = None
    is_admin: bool | None = None

    @model_validator(mode="after")
    def validate_non_empty_patch(self) -> "UpdateAdminUserRequest":
        if self.is_active is None and self.is_admin is None:
            raise ValueError("At least one field must be provided.")
        return self


class UserListResponse(BaseModel):
    items: list[UserSummary] = Field(default_factory=list)
    total: int
    limit: int
    offset: int


class AdminUserSummary(UserSummary):
    disabled_at: str | None = None
