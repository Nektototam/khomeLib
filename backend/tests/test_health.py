from types import SimpleNamespace

from app.api.routes import health as health_route
from app.core.runtime_health import DependencyProbeResult
from app.core.version import get_product_version


def test_live_returns_ok_without_touching_readiness_probes(client, monkeypatch) -> None:
    monkeypatch.setattr(
        health_route,
        "get_runtime_readiness_report",
        lambda: (_ for _ in ()).throw(AssertionError("live must not call readiness probes")),
    )

    response = client.get("/api/v1/health/live")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["version"] == get_product_version()
    assert isinstance(response.json()["ai_usage_reporting_enabled"], bool)


def test_root_returns_ok(client) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["version"] == get_product_version()
    assert isinstance(response.json()["ai_usage_reporting_enabled"], bool)


def test_ready_returns_ok_with_machine_readable_checks(client, monkeypatch) -> None:
    monkeypatch.setattr(
        health_route,
        "get_runtime_readiness_report",
        lambda: SimpleNamespace(
            is_ready=True,
            checks={
                "database": DependencyProbeResult(status="ok", detail="reachable"),
                "redis": DependencyProbeResult(status="ok", detail="reachable"),
            },
        ),
    )

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["version"] == get_product_version()
    assert isinstance(response.json()["ai_usage_reporting_enabled"], bool)
    assert response.json()["checks"] == {
        "database": {"status": "ok", "detail": "reachable", "error_type": None},
        "redis": {"status": "ok", "detail": "reachable", "error_type": None},
    }


def test_ready_returns_503_when_database_probe_fails(client, monkeypatch) -> None:
    monkeypatch.setattr(
        health_route,
        "get_runtime_readiness_report",
        lambda: SimpleNamespace(
            is_ready=False,
            checks={
                "database": DependencyProbeResult(
                    status="error",
                    detail="database probe failed",
                    error_type="OperationalError",
                ),
                "redis": DependencyProbeResult(status="ok", detail="reachable"),
            },
        ),
    )

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
    assert response.json()["checks"]["database"] == {
        "status": "error",
        "detail": "database probe failed",
        "error_type": "OperationalError",
    }
    assert response.json()["checks"]["redis"] == {
        "status": "ok",
        "detail": "reachable",
        "error_type": None,
    }


def test_ready_returns_503_when_redis_probe_fails(client, monkeypatch) -> None:
    monkeypatch.setattr(
        health_route,
        "get_runtime_readiness_report",
        lambda: SimpleNamespace(
            is_ready=False,
            checks={
                "database": DependencyProbeResult(status="ok", detail="reachable"),
                "redis": DependencyProbeResult(
                    status="error",
                    detail="redis probe failed",
                    error_type="RedisError",
                ),
            },
        ),
    )

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
    assert response.json()["checks"]["redis"] == {
        "status": "error",
        "detail": "redis probe failed",
        "error_type": "RedisError",
    }
