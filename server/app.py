from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api import api_router
from util.common import is_running_in_lambda
from util.store import DataStore, create_default_store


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

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(api_router)
    return app


app = create_app()
