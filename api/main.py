import json
import os
import tempfile
import threading
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, field_validator

app = FastAPI()

STORE_FILE = Path("/data/store.json")
_lock = threading.Lock()

VALID_DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
EMPTY_DAY_PLAN: dict = {d: None for d in VALID_DAYS}


def current_week_key(today: Optional[date] = None) -> str:
    today = today or date.today()
    monday = today - timedelta(days=today.weekday())
    return monday.isoformat()


Week = Literal["this", "next"]


def week_key_for(week: Week) -> str:
    return current_week_key(date.today() + timedelta(days=7 if week == "next" else 0))


def _read_store() -> dict:
    if not STORE_FILE.exists():
        return {"weeks": {}, "templates": {}, "ratings": {}}
    try:
        store = json.loads(STORE_FILE.read_text())
    except ValueError:  # bad JSON or bad text encoding
        store = None
    if not isinstance(store, dict):
        # Set the damaged file aside, or the next save would overwrite it for good.
        os.replace(STORE_FILE, STORE_FILE.with_name(f"store.damaged-{datetime.now():%Y%m%d-%H%M%S-%f}.json"))
        return {"weeks": {}, "templates": {}, "ratings": {}}
    store.setdefault("weeks", {})
    store.setdefault("templates", {})
    store.setdefault("ratings", {})
    return store


def _write_store(store: dict) -> None:
    STORE_FILE.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=STORE_FILE.parent)
    try:
        with os.fdopen(fd, 'w') as f:
            json.dump(store, f)
        os.replace(tmp, STORE_FILE)
    except Exception:
        os.unlink(tmp)
        raise


def _get_week(store: dict, week_key: str) -> dict:
    return store["weeks"].get(week_key, dict(EMPTY_DAY_PLAN))


@app.get("/api/plan")
def get_plan():
    with _lock:
        store = _read_store()
        return _get_week(store, current_week_key())


@app.get("/api/plan/next")
def get_next_plan():
    with _lock:
        return _get_week(_read_store(), week_key_for("next"))


class DayUpdate(BaseModel):
    recipe: Optional[str] = None
    servings: Optional[int] = None

    @field_validator('recipe')
    @classmethod
    def cap_length(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and len(v) > 200:
            raise ValueError('recipe name too long (max 200 chars)')
        return v


@app.patch("/api/plan/{day}")
@app.patch("/api/plan/{week}/{day}")
def patch_day(day: str, body: DayUpdate, week: Week = "this"):
    if day not in VALID_DAYS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid day '{day}'. Must be one of: {list(VALID_DAYS)}"
        )
    if body.recipe is not None and (body.servings is None or body.servings < 1):
        raise HTTPException(
            status_code=400,
            detail="servings must be a positive integer when setting a recipe"
        )

    with _lock:
        store = _read_store()
        week_key = week_key_for(week)
        plan = _get_week(store, week_key)
        plan[day] = None if body.recipe is None else {"recipe": body.recipe, "servings": body.servings}
        store["weeks"][week_key] = plan
        _write_store(store)
        return plan


@app.get("/api/plan/history")
def list_history(limit: int = 8):
    with _lock:
        store = _read_store()
        current = current_week_key()
        past_keys = sorted(
            (k for k in store["weeks"] if k < current),
            reverse=True,
        )[:limit]
        return [
            {"week_key": k, "days_filled": sum(1 for v in store["weeks"][k].values() if v)}
            for k in past_keys
        ]


@app.get("/api/plan/history/{week_key}")
def get_history_week(week_key: str):
    with _lock:
        store = _read_store()
        if week_key not in store["weeks"]:
            raise HTTPException(status_code=404, detail=f"No plan found for week '{week_key}'")
        return store["weeks"][week_key]


@app.post("/api/plan/history/{week_key}/copy")
@app.post("/api/plan/history/{week_key}/copy/{week}")
def copy_history_week(week_key: str, week: Week = "this"):
    with _lock:
        store = _read_store()
        if week_key not in store["weeks"]:
            raise HTTPException(status_code=404, detail=f"No plan found for week '{week_key}'")
        target = week_key_for(week)
        store["weeks"][target] = dict(store["weeks"][week_key])
        _write_store(store)
        return store["weeks"][target]


class DayPlanEntry(BaseModel):
    recipe: str
    servings: int

    @field_validator('recipe')
    @classmethod
    def cap_length(cls, v: str) -> str:
        if len(v) > 200:
            raise ValueError('recipe name too long (max 200 chars)')
        return v

    @field_validator('servings')
    @classmethod
    def positive_servings(cls, v: int) -> int:
        if v < 1:
            raise ValueError('servings must be a positive integer')
        return v


class TemplateCreate(BaseModel):
    name: str
    plan: dict[str, Optional[DayPlanEntry]]

    @field_validator('name')
    @classmethod
    def no_slash(cls, v: str) -> str:
        # The name is used as a URL path segment; "/" would never route back.
        if "/" in v:
            raise ValueError('template name must not contain "/"')
        return v

    @field_validator('plan')
    @classmethod
    def exact_day_keys(cls, v: dict) -> dict:
        if set(v.keys()) != set(VALID_DAYS):
            raise ValueError(f'plan must have exactly these day keys: {list(VALID_DAYS)}')
        return v


@app.get("/api/templates")
def list_templates():
    with _lock:
        store = _read_store()
        return sorted(store["templates"].keys())


@app.post("/api/templates")
def save_template(body: TemplateCreate):
    with _lock:
        store = _read_store()
        store["templates"][body.name] = {
            day: (entry.model_dump() if entry else None)
            for day, entry in body.plan.items()
        }
        _write_store(store)
        return {"name": body.name}


@app.post("/api/templates/{name}/apply")
@app.post("/api/templates/{name}/apply/{week}")
def apply_template(name: str, week: Week = "this"):
    with _lock:
        store = _read_store()
        if name not in store["templates"]:
            raise HTTPException(status_code=404, detail=f"No template named '{name}'")
        target = week_key_for(week)
        store["weeks"][target] = dict(store["templates"][name])
        _write_store(store)
        return store["weeks"][target]


@app.delete("/api/templates/{name}")
def delete_template(name: str):
    with _lock:
        store = _read_store()
        if name not in store["templates"]:
            raise HTTPException(status_code=404, detail=f"No template named '{name}'")
        del store["templates"][name]
        _write_store(store)
        return {"deleted": name}


class RatingUpdate(BaseModel):
    rating: Optional[str] = None

    @field_validator('rating')
    @classmethod
    def valid_rating(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in ("up", "down"):
            raise ValueError('rating must be "up", "down", or null')
        return v


@app.get("/api/ratings")
def get_ratings():
    with _lock:
        return _read_store()["ratings"]


@app.put("/api/ratings/{title}")
def put_rating(title: str, body: RatingUpdate):
    with _lock:
        store = _read_store()
        if body.rating is None:
            store["ratings"].pop(title, None)
        else:
            store["ratings"][title] = body.rating
        _write_store(store)
        return store["ratings"]
