from __future__ import annotations

import os

import requests

from util.store import load_sensitive_info_file

DEFAULT_GITHUB_REPO = "ianrandman/personal-site"


def dispatch_workflow(
    workflow_file: str,
    inputs: dict[str, str] | None = None,
) -> tuple[bool, str]:
    token = os.environ.get("GITHUB_ACTIONS_TOKEN")
    if not token:
        token = str(load_sensitive_info_file().get("github_actions_token", ""))
    if not token:
        return False, "Missing GITHUB_ACTIONS_TOKEN"

    repo = os.environ.get("GITHUB_REPO", DEFAULT_GITHUB_REPO)
    url = f"https://api.github.com/repos/{repo}/actions/workflows/{workflow_file}/dispatches"
    resp = requests.post(
        url,
        json={"ref": "main", "inputs": inputs or {}},
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "X-GitHub-Api-Version": "2022-11-28",
        },
        timeout=10,
    )
    if resp.status_code == 204:
        return True, "dispatched"
    return False, f"HTTP {resp.status_code}: {resp.text[:300]}"
