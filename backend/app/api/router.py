from fastapi import APIRouter

from app.api.routes import admin, ai, content_items, health, storage_roots

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(storage_roots.router, prefix="/storage-roots", tags=["storage-roots"])
api_router.include_router(content_items.router, prefix="/content-items", tags=["content-items"])
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
api_router.include_router(ai.router, prefix="/ai", tags=["ai"])
