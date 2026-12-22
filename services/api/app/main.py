from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.assistance import router as assistance_router
from app.device_events import router as device_events_router

app = FastAPI(
    title="SmartFit API",
    version="0.1.0",
    description="Local API for the SmartFit interactive retail fitting room.",
)
app.include_router(device_events_router)
app.include_router(assistance_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["system"])
async def health() -> dict[str, str]:
    """Return a lightweight status response for local readiness checks."""
    return {"status": "healthy", "service": "smartfit-api", "version": "0.1.0"}
