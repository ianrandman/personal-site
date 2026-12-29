from __future__ import annotations

from typing import Any

from mangum import Mangum

from app import app

_asgi_handler = Mangum(app, lifespan="off")


def handler(event: Any, context: Any) -> Any:
    if isinstance(event, dict) and event.get("source") == "aws.scheduler":
        return {"statusCode": 200, "body": "warm"}
    return _asgi_handler(event, context)
