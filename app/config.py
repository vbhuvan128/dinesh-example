from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from supabase import Client, create_client
from supabase.lib.client_options import ClientOptions as BaseClientOptions
from supabase.lib.client_options import SyncClientOptions as ClientOptions


@dataclass(frozen=True)
class Settings:
    supabase_url: str
    supabase_anon_key: str
    frontend_url: str


def get_settings() -> Settings:
    """Load and validate environment variables.

    Reads from project-root/.env (via python-dotenv) and the process environment.
    """

    # Load project-root/.env explicitly so it works regardless of current working directory.
    project_root_env = Path(__file__).resolve().parents[1] / ".env"
    load_dotenv(dotenv_path=project_root_env, override=False)

    supabase_url = os.getenv("SUPABASE_URL")
    supabase_anon_key = os.getenv("SUPABASE_ANON_KEY")
    frontend_url = os.getenv("FRONTEND_URL") or "http://localhost:8080"

    missing = [
        name
        for name, value in [("SUPABASE_URL", supabase_url), ("SUPABASE_ANON_KEY", supabase_anon_key)]
        if not value
    ]
    if missing:
        raise RuntimeError(
            "Missing required environment variables: " + ", ".join(missing) + ". "
            "Add them to your project-root/.env (do not commit secrets)."
        )

    return Settings(supabase_url=supabase_url, supabase_anon_key=supabase_anon_key, frontend_url=frontend_url)


@lru_cache(maxsize=1)
def get_supabase_client() -> Client:
    settings = get_settings()
    return create_client(settings.supabase_url, settings.supabase_anon_key)


def create_supabase_client_for_jwt(jwt: str) -> Client:
    """Create a Supabase client scoped to a specific user session.

    We still use the anon key as the API key, but send the user's JWT as the
    Authorization header so PostgREST requests run under that user's role and
    Supabase RLS policies are enforced.
    """

    settings = get_settings()
    options = ClientOptions(
        headers={"Authorization": f"Bearer {jwt}"},
        persist_session=False,
        auto_refresh_token=False,
    )
    return create_client(settings.supabase_url, settings.supabase_anon_key, options=options)
