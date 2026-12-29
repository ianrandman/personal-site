from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from api import api_router
from util.common import is_running_in_lambda
from util.store import DataStore, create_default_store

SERVER_DIR = Path(__file__).resolve().parent
STATIC_DIR = SERVER_DIR / "static"


def create_app(store: DataStore | None = None) -> FastAPI:
    app = FastAPI(title="personal-site-backend")
    app.state.store = store if store is not None else create_default_store()

    # In Lambda, CORS is handled exclusively by the Lambda Function URL to prevent
    # duplicate Access-Control-Allow-Origin headers.
    if not is_running_in_lambda():
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_headers=["Content-Type", "Authorization"],
            allow_methods=["GET", "PUT", "POST", "DELETE", "OPTIONS"],
        )
        if STATIC_DIR.exists():
            app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(api_router)
    return app


app = create_app()
