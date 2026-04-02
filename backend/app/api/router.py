from fastapi import APIRouter

from app.api.routes import admin, ai, content_files, content_items, health, search, storage_roots

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(storage_roots.router, prefix="/storage-roots", tags=["storage-roots"])
api_router.include_router(content_files.router, prefix="/content-files", tags=["content-files"])
api_router.include_router(content_items.router, prefix="/content-items", tags=["content-items"])
api_router.include_router(search.router, prefix="/search", tags=["search"])
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
api_router.include_router(ai.router, prefix="/ai", tags=["ai"])
