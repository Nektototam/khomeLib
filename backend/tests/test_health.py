from app.core.version import get_product_version


def test_root_returns_ok(client) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["version"] == get_product_version()


def test_ready_returns_ok(client) -> None:
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["version"] == get_product_version()
