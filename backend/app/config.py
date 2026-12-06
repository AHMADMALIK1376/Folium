import re

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9._-]+$")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://folium:folium@localhost:5433/folium"
    # Must stay "production" so an unset ENVIRONMENT fails closed. This no longer
    # gates authentication, but it does gate exposure of the interactive API docs.
    environment: str = "production"
    # Origins allowed to call this API from a browser. Comma-separated, because
    # `localhost` and `127.0.0.1` are different origins to a browser even though
    # they are the same machine, and Next.js prints both on startup — so a
    # single value silently rejects half the URLs a developer might open.
    #
    # Port 3100 is where the Playwright suite serves its own production build,
    # deliberately away from 3000 so a run cannot adopt — or be disrupted by — a
    # dev server. Without it here, every browser-side mutation in that suite
    # fails CORS while server-rendered reads keep working, which reads as a bug
    # in the app rather than in its configuration.
    #
    # This default is development-only. Deployments set FRONTEND_ORIGIN
    # explicitly; see DEPLOY.md.
    frontend_origin: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:3100,http://127.0.0.1:3100"
    )

    # Supabase project URL, e.g. https://abc.supabase.co. The issuer and JWKS
    # URL are derived from it rather than configured separately so they cannot
    # drift apart.
    supabase_url: str = ""

    jwks_cache_ttl_seconds: int = 600

    # Supabase service-role key, used for exactly one thing: reading and writing
    # attachment objects in Storage. It bypasses RLS, so it is the most
    # dangerous value in this file and must never reach the browser — nothing
    # here is served to the frontend, and NEXT_PUBLIC_* is the frontend's own
    # config.
    #
    # Phase 5-ii took this on deliberately, having weighed the alternative:
    # letting the browser upload straight to Storage under RLS policies would
    # need no key, but it would express Folium's ownership-plus-shares rules a
    # second time in SQL. Two implementations of one permission model drift, and
    # the first disagreement is someone reading a document they were removed
    # from. One source of truth is worth one secret.
    #
    # Blank by default, and blank means attachments are simply off — the routes
    # answer 503 and the editor omits the panel. CI holds no Supabase
    # credentials and must still run the whole suite.
    supabase_service_role_key: str = ""

    # Connection string for a y-sweet server, e.g.
    # ys://<token>@localhost:8080 locally, or the Jamsocket-issued value.
    #
    # Blank by default, and blank means collaboration is simply off: the editor
    # falls back to the single-user autosave it has had since Phase 2C-ii. A
    # deployment that has not configured this is not broken, and CI needs no
    # vendor to run the suite.
    y_sweet_connection_string: str = ""

    # Publishing documents to GitHub as Markdown (Phase 22).
    #
    # A fine-grained personal access token with Contents: read/write on ONE
    # repository. Held as a SecretStr so that printing the settings object, or a
    # traceback that includes it, shows asterisks. Backend only: nothing here is
    # served to the browser, and there is deliberately no NEXT_PUBLIC_ twin.
    #
    # Blank means publishing is off -- the routes answer 503 and the editor
    # omits the button -- exactly as for collaboration and attachments.
    github_token: SecretStr = SecretStr("")
    # "owner/name". Validated at startup so a typo fails the deploy, not the
    # first person to press Publish.
    github_repo: str = ""
    github_branch: str = "main"
    # Optional folder inside the repo that every published path sits under.
    github_base_path: str = ""

    # AI (M6, #70). SecretStr for the same reason as github_token: never shown
    # by printing the settings object or a traceback that includes it, and
    # nothing here is served to the browser -- the frontend reaches AI only
    # through the Folium API's own SSE endpoints.
    #
    # Blank means AI is simply off -- GET /features omits it and the editor
    # hides every AI entry point -- exactly like attachments, collaboration
    # and GitHub publishing above. CI holds no Anthropic credentials and must
    # still run the whole suite.
    anthropic_api_key: SecretStr = SecretStr("")
    # The kill switch: independent of the key above on purpose. Pulling a key
    # out of the deployment's secrets to stop a cost spike is slow and touches
    # something sensitive; flipping one boolean is neither. Defaults on, so a
    # deployment that only sets the key gets AI without a second step -- this
    # is the switch an operator reaches for to turn AI off in an emergency,
    # not one anyone has to turn on.
    ai_enabled: bool = True
    # Requests a single user may make in a day (services/ai/limiter.py).
    ai_daily_limit: int = 20
    ai_model: str = "claude-sonnet-5"

    @field_validator("database_url")
    @classmethod
    def _async_driver(cls, v: str) -> str:
        """Accept the connection string exactly as Supabase hands it out.

        Supabase's "Connection string" starts `postgresql://` (Heroku-style
        hosts use `postgres://`). With no driver named, SQLAlchemy loads
        psycopg2, which is not a dependency, so a deployment that pasted the
        string as DEPLOY.md says would fail on its first request. Only the bare
        prefixes are rewritten; a URL that names a driver is left as given.
        """
        v = v.strip()
        for bare in ("postgresql://", "postgres://"):
            if v.startswith(bare):
                return "postgresql+asyncpg://" + v[len(bare):]
        return v

    @field_validator("github_repo")
    @classmethod
    def _repo_shape(cls, v: str) -> str:
        v = v.strip()
        if v and not _REPO_RE.match(v):
            raise ValueError("GITHUB_REPO must look like owner/name")
        return v

    @field_validator("github_branch")
    @classmethod
    def _branch_shape(cls, v: str) -> str:
        v = v.strip() or "main"
        if ".." in v or v.startswith(("/", "-")) or any(c.isspace() or c in "~^:?*[\\" for c in v):
            raise ValueError("GITHUB_BRANCH is not a valid branch name")
        return v

    @field_validator("github_base_path")
    @classmethod
    def _base_path_shape(cls, v: str) -> str:
        v = v.strip().strip("/")
        if not v:
            return ""
        parts = v.split("/")
        if any(p in ("", ".", "..", ".git") or "\\" in p for p in parts):
            raise ValueError("GITHUB_BASE_PATH must be a plain relative folder")
        return v

    @property
    def github_publish_enabled(self) -> bool:
        return bool(self.github_token.get_secret_value().strip() and self.github_repo)

    @property
    def is_development(self) -> bool:
        return self.environment == "development"

    @property
    def collaboration_enabled(self) -> bool:
        return bool(self.y_sweet_connection_string.strip())

    @property
    def attachments_enabled(self) -> bool:
        """Attachments need both a project to talk to and a key to talk with."""
        return bool(self.supabase_service_role_key.strip() and self.supabase_url.strip())

    @property
    def ai_available(self) -> bool:
        return bool(self.anthropic_api_key.get_secret_value().strip()) and self.ai_enabled

    @property
    def storage_url(self) -> str:
        return f"{self._supabase_base}/storage/v1"

    @property
    def cors_origins(self) -> list[str]:
        """Allowed browser origins, parsed from the comma-separated setting.

        Blank entries are dropped so a trailing comma cannot produce an empty
        origin, which CORSMiddleware would treat as a value to match against.
        A trailing slash is dropped too: browsers send Origin without one, so
        a URL copied from the address bar would otherwise match nothing.
        """
        origins = (o.strip().rstrip("/") for o in self.frontend_origin.split(","))
        return [o for o in origins if o]

    @property
    def _supabase_base(self) -> str:
        return self.supabase_url.rstrip("/")

    @property
    def jwt_issuer(self) -> str:
        return f"{self._supabase_base}/auth/v1"

    @property
    def jwks_url(self) -> str:
        return f"{self._supabase_base}/auth/v1/.well-known/jwks.json"

    @property
    def jwt_audience(self) -> str:
        return "authenticated"


settings = Settings()
