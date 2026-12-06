import pytest

from app.config import Settings


@pytest.fixture(autouse=True)
def _no_github_settings_from_the_shell(monkeypatch):
    # `_env_file=None` skips `.env`, not the process environment. GITHUB_TOKEN in
    # particular is exported by the gh CLI and many dev setups, so without this
    # a test that expects publishing to be off passes or fails depending on the
    # machine rather than the code.
    for name in (
        "GITHUB_TOKEN",
        "GITHUB_REPO",
        "GITHUB_BRANCH",
        "GITHUB_BASE_PATH",
        "ANTHROPIC_API_KEY",
    ):
        monkeypatch.delenv(name, raising=False)


def test_supabase_urls_are_derived_from_project_url():
    s = Settings(_env_file=None, supabase_url="https://abc.supabase.co")
    assert s.jwks_url == "https://abc.supabase.co/auth/v1/.well-known/jwks.json"
    assert s.jwt_issuer == "https://abc.supabase.co/auth/v1"


def test_trailing_slash_on_project_url_is_normalised():
    s = Settings(_env_file=None, supabase_url="https://abc.supabase.co/")
    assert s.jwks_url == "https://abc.supabase.co/auth/v1/.well-known/jwks.json"
    assert s.jwt_issuer == "https://abc.supabase.co/auth/v1"


def test_audience_and_ttl_defaults():
    s = Settings(_env_file=None, supabase_url="https://abc.supabase.co")
    assert s.jwt_audience == "authenticated"
    assert s.jwks_cache_ttl_seconds == 600


def test_environment_still_defaults_to_production(monkeypatch):
    """The code default must be the safe value even with no env var set:
    an unset ENVIRONMENT must never silently enable development behaviour."""
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    assert Settings(_env_file=None).environment == "production"


def test_cors_origins_splits_a_comma_separated_list():
    s = Settings(_env_file=None, frontend_origin="http://a.test,http://b.test")
    assert s.cors_origins == ["http://a.test", "http://b.test"]


def test_cors_origins_trims_whitespace_and_drops_blanks():
    # A trailing comma would otherwise yield an empty origin, which
    # CORSMiddleware treats as a value to match against.
    s = Settings(_env_file=None, frontend_origin=" http://a.test , , http://b.test ,")
    assert s.cors_origins == ["http://a.test", "http://b.test"]


def test_cors_origins_allows_both_localhost_and_loopback_by_default():
    """A browser treats localhost and 127.0.0.1 as different origins, and
    Next.js prints both on startup. Allowing only one rejects the other's
    preflight with a 400 that looks like a server fault."""
    s = Settings(_env_file=None)
    assert "http://localhost:3000" in s.cors_origins
    assert "http://127.0.0.1:3000" in s.cors_origins


def test_cors_origins_allow_the_playwright_port_by_default():
    """The e2e suite serves its own build on 3100, away from any dev server.

    Without this the suite's server-rendered reads succeed while every
    browser-side mutation fails CORS — which presents as a broken app rather
    than a misconfigured one.
    """
    s = Settings(_env_file=None)
    assert "http://localhost:3100" in s.cors_origins


def test_a_single_origin_still_works():
    s = Settings(_env_file=None, frontend_origin="https://folium.app")
    # The permissive default is development-only: one explicit value replaces it
    # entirely, so a deployment never inherits a localhost origin.
    assert s.cors_origins == ["https://folium.app"]


def test_attachments_are_off_without_a_service_role_key():
    """Blank means off, exactly as a blank y-sweet string means off.

    CI holds no Supabase credentials, so a feature that could not be disabled
    would be a feature nobody else could run the suite against.
    """
    s = Settings(_env_file=None, supabase_url="https://abc.supabase.co")
    assert s.attachments_enabled is False


def test_attachments_need_a_project_as_well_as_a_key():
    """A key with nowhere to send it is not a working configuration."""
    assert (
        Settings(
            _env_file=None, supabase_url="", supabase_service_role_key="service-key"
        ).attachments_enabled
        is False
    )


def test_attachments_are_on_when_both_are_present():
    s = Settings(
        _env_file=None,
        supabase_url="https://abc.supabase.co",
        supabase_service_role_key="service-key",
    )
    assert s.attachments_enabled is True
    assert s.storage_url == "https://abc.supabase.co/storage/v1"


def test_whitespace_is_not_a_service_role_key():
    s = Settings(
        _env_file=None, supabase_url="https://abc.supabase.co", supabase_service_role_key="   "
    )
    assert s.attachments_enabled is False


def test_ai_is_off_without_a_key():
    """Blank means off, exactly as the other optional services (#70): CI holds
    no Anthropic credentials either, and must still run the whole suite."""
    s = Settings(_env_file=None)
    assert s.ai_available is False


def test_ai_is_on_once_a_key_is_present():
    s = Settings(_env_file=None, anthropic_api_key="sk-ant-test")
    assert s.ai_available is True


def test_whitespace_is_not_an_api_key():
    s = Settings(_env_file=None, anthropic_api_key="   ")
    assert s.ai_available is False


def test_the_kill_switch_overrides_a_configured_key():
    """A key alone is not enough: AI_ENABLED is the deliberate, independent
    toggle ops can flip off in an emergency without touching the secret."""
    s = Settings(_env_file=None, anthropic_api_key="sk-ant-test", ai_enabled=False)
    assert s.ai_available is False


def test_ai_defaults():
    s = Settings(_env_file=None, anthropic_api_key="sk-ant-test")
    assert s.ai_enabled is True
    assert s.ai_daily_limit == 20
    assert s.ai_model


def test_github_publishing_is_off_by_default():
    assert Settings(_env_file=None).github_publish_enabled is False


def test_github_publishing_needs_token_and_repo():
    assert Settings(_env_file=None, github_token="t").github_publish_enabled is False
    assert Settings(_env_file=None, github_repo="a/b").github_publish_enabled is False
    on = Settings(_env_file=None, github_token="t", github_repo="a/b")
    assert on.github_publish_enabled is True
    assert on.github_branch == "main"


def test_github_repo_must_be_owner_slash_name():
    import pytest

    for bad in ("justname", "a/b/c", "a b/c", "/b", "a/"):
        with pytest.raises(ValueError):
            Settings(_env_file=None, github_repo=bad)


def test_github_base_path_is_normalised_and_safe():
    import pytest

    assert Settings(_env_file=None, github_base_path="/docs/design/").github_base_path == "docs/design"
    for bad in ("../x", "a/../b", ".git/x"):
        with pytest.raises(ValueError):
            Settings(_env_file=None, github_base_path=bad)


def test_the_github_token_is_redacted_when_settings_are_printed():
    s = Settings(_env_file=None, github_token="ghp_supersecret", github_repo="a/b")
    assert "ghp_supersecret" not in repr(s)
    assert "ghp_supersecret" not in str(s)


@pytest.mark.parametrize(
    "given",
    [
        "postgresql://postgres.ref:pw@aws-1-ap-south-1.pooler.supabase.com:5432/postgres",
        "postgres://postgres.ref:pw@aws-1-ap-south-1.pooler.supabase.com:5432/postgres",
        "postgresql+asyncpg://postgres.ref:pw@aws-1-ap-south-1.pooler.supabase.com:5432/postgres",
    ],
)
def test_database_url_takes_the_string_supabase_hands_out(given):
    # Supabase's "Connection string" starts postgresql://, and DEPLOY.md says
    # to paste it. Without the +asyncpg driver SQLAlchemy reaches for psycopg2,
    # which is not installed, and the service dies on its first request.
    s = Settings(_env_file=None, database_url=given)
    assert s.database_url == (
        "postgresql+asyncpg://postgres.ref:pw@aws-1-ap-south-1.pooler.supabase.com:5432/postgres"
    )


def test_database_url_leaves_other_drivers_alone():
    # Only the bare prefixes are rewritten. An explicit driver is a choice.
    s = Settings(_env_file=None, database_url="postgresql+psycopg://u:p@h/db")
    assert s.database_url == "postgresql+psycopg://u:p@h/db"


def test_database_url_ignores_surrounding_whitespace():
    s = Settings(_env_file=None, database_url="  postgresql://u:p@h/db\n")
    assert s.database_url == "postgresql+asyncpg://u:p@h/db"


def test_cors_origins_drop_a_trailing_slash():
    # Browsers send Origin without one. Copying "https://x.vercel.app/" from the
    # address bar into FRONTEND_ORIGIN used to block every request from it.
    s = Settings(_env_file=None, frontend_origin="https://folium.vercel.app/, http://localhost:3000")
    assert s.cors_origins == ["https://folium.vercel.app", "http://localhost:3000"]
