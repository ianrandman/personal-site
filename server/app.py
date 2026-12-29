from __future__ import annotations

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from api import api_router
from util.common import is_running_in_lambda
from util.store import DataStore, create_default_store


def create_app(store: DataStore | None = None) -> FastAPI:
    app = FastAPI(title="personal-site-backend")
    app.state.store = store if store is not None else create_default_store()
    app.add_middleware(GZipMiddleware, minimum_size=500)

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
    def health(response: Response) -> dict[str, str]:
        response.headers["Cache-Control"] = "no-store"
        return {"status": "ok"}

    app.include_router(api_router)
    return app


app = create_app()
