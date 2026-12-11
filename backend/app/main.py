from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import CORS_ORIGINS, UPLOAD_DIR
from .db import Base, SessionLocal, engine
from .routers import aicoreapi_router, auth_router, coreapi_router, crmapi_router, ws_router
from .seed import seed_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "sqlite":
        with engine.begin() as conn:
            cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(roles)").fetchall()]
            if "is_global" not in cols:
                conn.exec_driver_sql("ALTER TABLE roles ADD COLUMN is_global BOOLEAN DEFAULT 0")
            drive_cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(drive_items)").fetchall()]
            if "lead_id" not in drive_cols:
                conn.exec_driver_sql("ALTER TABLE drive_items ADD COLUMN lead_id INTEGER")
            fup_cols = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(follow_ups)").fetchall()]
            if "reschedule_history_json" not in fup_cols:
                conn.exec_driver_sql("ALTER TABLE follow_ups ADD COLUMN reschedule_history_json TEXT DEFAULT '[]'")
            if "comments_json" not in fup_cols:
                conn.exec_driver_sql("ALTER TABLE follow_ups ADD COLUMN comments_json TEXT DEFAULT '[]'")
            if "completion_note" not in fup_cols:
                conn.exec_driver_sql("ALTER TABLE follow_ups ADD COLUMN completion_note TEXT DEFAULT ''")
            q_cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(quotations)").fetchall()}
            q_migrations = [
                ("version", "INTEGER DEFAULT 1"),
                ("parent_quotation_id", "INTEGER"),
                ("is_starred", "BOOLEAN DEFAULT 0"),
                ("pricing_mode", "VARCHAR(20) DEFAULT 'legacy'"),
                ("prices_locked", "BOOLEAN DEFAULT 1"),
                ("prices_locked_at", "VARCHAR(40) DEFAULT ''"),
                ("prices_locked_by_id", "INTEGER"),
                ("prices_locked_by_name", "VARCHAR(160) DEFAULT ''"),
                ("room_order_json", "TEXT DEFAULT '[]'"),
                ("designing_fee_pct", "FLOAT DEFAULT 0.0"),
                ("designing_fee_amount", "FLOAT DEFAULT 0.0"),
                ("other_charges_pct", "FLOAT DEFAULT 0.0"),
                ("other_charges_amount", "FLOAT DEFAULT 0.0"),
                ("discount_pct", "FLOAT DEFAULT 0.0"),
                ("tax_pct", "FLOAT DEFAULT 18.0"),
                ("client_details_json", "TEXT DEFAULT '{}'"),
                ("material_specs_json", "TEXT DEFAULT '[]'"),
                ("payment_slabs_json", "TEXT DEFAULT '[]'"),
                ("terms_text", "TEXT DEFAULT ''"),
                ("contract_project_id", "INTEGER"),
                ("stage_changed_at", "DATETIME"),
            ]
            for col_name, col_def in q_migrations:
                if col_name not in q_cols:
                    conn.exec_driver_sql(f"ALTER TABLE quotations ADD COLUMN {col_name} {col_def}")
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


_FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if _FRONTEND_DIST.is_dir():
    _assets_dir = _FRONTEND_DIST / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith(("auth/", "coreapi/", "crmapi/", "aicoreapi/", "uploads/", "ws")):
            raise HTTPException(status_code=404, detail="Not found")
        target = (_FRONTEND_DIST / full_path).resolve()
        if full_path and target.is_file() and _FRONTEND_DIST.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(_FRONTEND_DIST / "index.html")
