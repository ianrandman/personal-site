from __future__ import annotations

import os
import time
import traceback

_SSM_PARAM_NAME = "/personal-site/api-distribution-id"
_cached_distribution_id: str | None = None


def _get_distribution_id() -> str:
    global _cached_distribution_id
    env_id = os.environ.get("CLOUDFRONT_DISTRIBUTION_ID")
    if env_id:
        return env_id
    if _cached_distribution_id:
        return _cached_distribution_id

    import boto3  # type: ignore

    ssm = boto3.client("ssm")
    resp = ssm.get_parameter(Name=_SSM_PARAM_NAME)
    value = str(resp.get("Parameter", {}).get("Value", "")).strip()
    if value:
        _cached_distribution_id = value
    return value


def invalidate_api_cache(paths: list[str] | None = None) -> tuple[bool, str]:
    """Create a CloudFront invalidation for API paths. Never raises."""
    items = paths if paths else ["/*"]
    try:
        dist_id = _get_distribution_id()
        if not dist_id:
            return False, "Missing CloudFront distribution ID"

        import boto3  # type: ignore

        cf = boto3.client("cloudfront")
        caller_ref = f"admin-{int(time.time() * 1000)}"
        resp = cf.create_invalidation(
            DistributionId=dist_id,
            InvalidationBatch={
                "Paths": {"Quantity": len(items), "Items": items},
                "CallerReference": caller_ref,
            },
        )
        inv_id = resp.get("Invalidation", {}).get("Id", "unknown")
        return True, inv_id
    except Exception as exc:
        traceback.print_exc()
        return False, str(exc)
