from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from postgrest.exceptions import APIError
from supabase_auth.types import AuthResponse

from .config import create_supabase_client_for_jwt, get_settings, get_supabase_client
from .crud import create_task, delete_task, list_tasks, update_task
from .schemas import TaskCreate, TaskOut, TaskUpdate


def _detect_vite_dev_port(project_root: Path) -> Optional[int]:
    """Best-effort detection of Vite dev server port from frontend vite.config.*"""

    frontend_dir = project_root / "frontend"
    if not frontend_dir.exists():
        return None

    candidates = list(frontend_dir.rglob("vite.config.*"))
    # Prefer the top-level project if multiple exist.
    candidates.sort(key=lambda p: len(p.parts))

    port_re = re.compile(r"\bport\s*:\s*(\d+)")
    for path in candidates:
        try:
            text = path.read_text(encoding="utf-8")
        except OSError:
            continue
        match = port_re.search(text)
        if match:
            try:
                return int(match.group(1))
            except ValueError:
                continue

    return None


def _cors_origins(project_root: Path) -> List[str]:
    port = _detect_vite_dev_port(project_root)
    if port is None:
        # Safe dev fallback: allow only localhost/loopback on any port.
        # (We still keep allow_origin_regex below as the last resort.)
        return []

    return [
        f"http://localhost:{port}",
        f"http://127.0.0.1:{port}",
    ]


PROJECT_ROOT = Path(__file__).resolve().parents[1]

logger = logging.getLogger("tasks_api")


def _configure_logging() -> None:
    # Keep it simple and production-friendly.
    # Uvicorn may configure its own loggers; this config covers app logs.
    log_level = ("INFO").upper()
    logging.basicConfig(level=log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

_configure_logging()
app = FastAPI(title="Tasks API", version="1.0.0")

origins = _cors_origins(PROJECT_ROOT)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=None if origins else r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
def unhandled_exception_handler(request, exc: Exception):
    # Avoid leaking secrets; return a generic error.
    logger.exception("Unhandled error")
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/health")
def health():
    return {"ok": True}


class OtpSendRequest(BaseModel):
    email: str = Field(..., min_length=3)


class OtpVerifyRequest(BaseModel):
    email: str = Field(..., min_length=3)
    token: str = Field(..., min_length=1)
    # For email OTP entered by user, this should be "email".
    # ("magiclink" is for link-based flows.)
    type: str = Field(default="email")


class SessionOut(BaseModel):
    access_token: str
    refresh_token: str
    expires_in: int
    expires_at: int | None = None
    token_type: str


class UserOut(BaseModel):
    id: str
    email: str | None = None


class VerifyOtpResponse(BaseModel):
    session: SessionOut
    user: UserOut


class AuthCodeExchangeRequest(BaseModel):
    code: str = Field(..., min_length=1)
    code_verifier: str | None = None
    redirect_to: str | None = None


def _extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing Authorization header")
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Authorization header")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Authorization header")
    return token


def get_current_user_jwt(authorization: str | None = Header(default=None)) -> str:
    jwt = _extract_bearer_token(authorization)
    supabase = get_supabase_client()
    try:
        # Validate token and fail fast with a 401.
        supabase.auth.get_user(jwt)
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    return jwt


@app.get("/auth/me", response_model=UserOut)
def auth_me(jwt: str = Depends(get_current_user_jwt)):
    supabase = get_supabase_client()
    try:
        user = supabase.auth.get_user(jwt).user
        if not user:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
        return UserOut(id=user.id, email=user.email)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/auth/otp/send")
def auth_send_otp(payload: OtpSendRequest):
    supabase = get_supabase_client()
    settings = get_settings()
    try:
        supabase.auth.sign_in_with_otp(
            {
                "email": payload.email,
                "options": {
                    "should_create_user": True,
                    "email_redirect_to": f"{settings.frontend_url}/login",
                },
            }
        )
        return {"ok": True}
    except Exception as exc:
        logger.exception("Supabase OTP send failed")
        msg = str(exc) or "Failed to send OTP email"
        if "Error sending magic link email" in msg:
            msg = (
                "Supabase could not send the email. "
                "Check Supabase Dashboard → Authentication → Email (SMTP). "
                "If custom SMTP is enabled, set a real SMTP host (e.g. smtp.gmail.com) or disable custom SMTP."
            )
        raise HTTPException(status_code=502, detail=msg) from exc


@app.post("/auth/otp/verify", response_model=VerifyOtpResponse)
def auth_verify_otp(payload: OtpVerifyRequest):
    supabase = get_supabase_client()
    try:
        resp: AuthResponse = supabase.auth.verify_otp(
            {"email": payload.email, "token": payload.token, "type": payload.type}
        )
        if not resp.session or not resp.user:
            raise HTTPException(status_code=401, detail="OTP verification failed")

        session = resp.session
        user = resp.user

        return VerifyOtpResponse(
            session=SessionOut(
                access_token=session.access_token,
                refresh_token=session.refresh_token,
                expires_in=session.expires_in,
                expires_at=session.expires_at,
                token_type=session.token_type,
            ),
            user=UserOut(id=user.id, email=user.email),
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/auth/exchange", response_model=VerifyOtpResponse)
def auth_exchange_code(payload: AuthCodeExchangeRequest):
    supabase = get_supabase_client()
    try:
        params: dict[str, str] = {"auth_code": payload.code}
        if payload.code_verifier:
            params["code_verifier"] = payload.code_verifier
        if payload.redirect_to:
            params["redirect_to"] = payload.redirect_to

        resp: AuthResponse = supabase.auth.exchange_code_for_session(params)
        if not resp.session or not resp.user:
            raise HTTPException(status_code=401, detail="Code exchange failed")

        session = resp.session
        user = resp.user

        return VerifyOtpResponse(
            session=SessionOut(
                access_token=session.access_token,
                refresh_token=session.refresh_token,
                expires_in=session.expires_in,
                expires_at=session.expires_at,
                token_type=session.token_type,
            ),
            user=UserOut(id=user.id, email=user.email),
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/tasks", response_model=list[TaskOut])
def api_list_tasks(jwt: str = Depends(get_current_user_jwt)):
    supabase = create_supabase_client_for_jwt(jwt)
    try:
        return list_tasks(supabase)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/tasks", response_model=TaskOut, status_code=201)
def api_create_task(task: TaskCreate, jwt: str = Depends(get_current_user_jwt)):
    supabase = create_supabase_client_for_jwt(jwt)
    try:
        return create_task(supabase, task)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.put("/tasks/{task_id}", response_model=TaskOut)
def api_update_task(task_id: str, task: TaskUpdate, jwt: str = Depends(get_current_user_jwt)):
    supabase = create_supabase_client_for_jwt(jwt)
    try:
        return update_task(supabase, task_id, task)
    except RuntimeError as exc:
        # Distinguish not-found from upstream errors when possible.
        if "not found" in str(exc).lower():
            raise HTTPException(status_code=404, detail="Task not found") from exc
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.delete("/tasks/{task_id}")
def api_delete_task(task_id: str, jwt: str = Depends(get_current_user_jwt)):
    supabase = create_supabase_client_for_jwt(jwt)
    try:
        delete_task(supabase, task_id)
        return {"ok": True, "id": task_id}
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
