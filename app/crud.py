from __future__ import annotations

from typing import Any, Dict, List, Optional

from postgrest.exceptions import APIError
from supabase import Client

from .schemas import TaskCreate, TaskOut, TaskUpdate


TASK_SELECT_FIELDS = "id,title,description,created_at"


def _coerce_single_row(data: Any) -> Optional[Dict[str, Any]]:
    if data is None:
        return None
    if isinstance(data, dict):
        return data
    if isinstance(data, list):
        return data[0] if data else None
    return None


def list_tasks(supabase: Client) -> List[TaskOut]:
    try:
        resp = supabase.table("tasks").select(TASK_SELECT_FIELDS).order("created_at", desc=True).execute()
        rows = resp.data or []
        return [TaskOut.model_validate(row) for row in rows]
    except APIError as exc:
        raise RuntimeError(f"Supabase list_tasks failed: {exc}") from exc


def create_task(supabase: Client, task: TaskCreate) -> TaskOut:
    try:
        payload = task.model_dump()
        resp = supabase.table("tasks").insert(payload).execute()
        row = _coerce_single_row(resp.data)
        if not row:
            raise RuntimeError("Supabase returned no row for create")
        return TaskOut.model_validate(row)
    except APIError as exc:
        raise RuntimeError(f"Supabase create_task failed: {exc}") from exc


def update_task(supabase: Client, task_id: str, task: TaskUpdate) -> TaskOut:
    try:
        payload = task.model_dump()
        resp = supabase.table("tasks").update(payload).eq("id", task_id).execute()
        row = _coerce_single_row(resp.data)
        if not row:
            raise RuntimeError("Task not found")
        return TaskOut.model_validate(row)
    except APIError as exc:
        raise RuntimeError(f"Supabase update_task failed: {exc}") from exc


def delete_task(supabase: Client, task_id: str) -> None:
    try:
        supabase.table("tasks").delete().eq("id", task_id).execute()
    except APIError as exc:
        raise RuntimeError(f"Supabase delete_task failed: {exc}") from exc
