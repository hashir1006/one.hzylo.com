from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import CORS_ORIGINS, UPLOAD_DIR
from .db import Base, SessionLocal, engine
from .routers import aicoreapi_router, auth_router, coreapi_router, crmapi_router, ws_router
from .seed import seed_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_db(db)
    yield


app = FastAPI(title="Hzylo One API (one.hzylo)", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

app.include_router(auth_router.router)
app.include_router(coreapi_router.router)
app.include_router(crmapi_router.router)
app.include_router(aicoreapi_router.router)
app.include_router(ws_router.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "one.hzylo"}
