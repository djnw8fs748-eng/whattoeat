from datetime import date

import pytest
from fastapi.testclient import TestClient
import api.main as main_module
from api.main import app

client = TestClient(app)
PASTA = {"recipe": "Pasta", "servings": 2}
CURRY = {"recipe": "Curry", "servings": 3}


@pytest.fixture(autouse=True)
def isolate_store(tmp_path, monkeypatch):
    monkeypatch.setattr(main_module, "STORE_FILE", tmp_path / "store.json")


def set_today(monkeypatch, day):
    class FakeDate(date):
        @classmethod
        def today(cls):
            return day
    monkeypatch.setattr(main_module, "date", FakeDate)


def test_next_week_is_separate_and_becomes_this_week_on_monday(monkeypatch):
    set_today(monkeypatch, date(2026, 12, 26))  # a Saturday, and next week is the last of the year
    client.patch("/api/plan/mon", json=PASTA)
    assert client.patch("/api/plan/next/mon", json=CURRY).json()["mon"] == CURRY
    assert client.get("/api/plan").json()["mon"] == PASTA
    assert client.get("/api/plan/next").json()["mon"] == CURRY
    assert client.get("/api/plan/history").json() == []

    set_today(monkeypatch, date(2026, 12, 28))
    assert client.get("/api/plan").json()["mon"] == CURRY
    assert client.get("/api/plan/next").json()["mon"] is None


def test_template_and_history_can_fill_next_week(monkeypatch):
    set_today(monkeypatch, date(2026, 12, 14))
    client.patch("/api/plan/tue", json=CURRY)
    client.post("/api/templates", json={"name": "Usual", "plan": {**client.get("/api/plan").json(), "tue": PASTA}})
    set_today(monkeypatch, date(2026, 12, 26))
    assert client.post("/api/templates/Usual/apply/next").json()["tue"] == PASTA
    assert client.post("/api/plan/history/2026-12-14/copy/next").json()["tue"] == CURRY
    assert client.get("/api/plan/next").json()["tue"] == CURRY
    assert client.get("/api/plan").json()["tue"] is None


def test_unknown_week_is_refused():
    assert client.patch("/api/plan/later/mon", json=PASTA).status_code == 422
