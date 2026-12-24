"""Shared pytest fixtures creating an isolated temporary SQLite DB seeded from the dataset."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.seed import seed_database


@pytest.fixture(scope="session")
def test_db_path(tmp_path_factory) -> Path:
    db_file = tmp_path_factory.mktemp("twiggy_db") / "test_twiggy.db"
    return db_file


@pytest.fixture(scope="session", autouse=True)
def isolated_db(test_db_path: Path):
    settings.database_path = str(test_db_path)
    settings.order_step_seconds = 0.2
    os.environ["DATABASE_PATH"] = str(test_db_path)
    seed_database(db_path=test_db_path, force=False)
    yield


@pytest.fixture(scope="session")
def client(isolated_db):
    from app.main import app

    with TestClient(app) as c:
        yield c


def make_eval_user(client: TestClient, *, diet="veg", allergens=None, city="Bengaluru", budget=500):
    resp = client.post(
        "/api/eval/token",
        json={
            "diet": diet,
            "allergens": allergens or [],
            "city": city,
            "budget": budget,
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    return data["token"], data["user_id"], {"Authorization": f"Bearer {data['token']}"}
