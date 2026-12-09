from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path):
    os.environ["HZYLO_DATA_DIR"] = str(tmp_path)
    os.environ["DATABASE_URL"] = f"sqlite:///{(tmp_path / 'test.db').as_posix()}"
    from app.main import app

    with TestClient(app) as c:
        yield c


def _auth_headers(client: TestClient) -> dict[str, str]:
    res = client.post("/auth/login", json={"email": "admin@one.hzylo.local", "password": "hzylo123"})
    assert res.status_code == 200
    token = res.json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_seed_and_auth_endpoints(client: TestClient):
    assert client.get("/health").json()["service"] == "one.hzylo"
    headers = _auth_headers(client)

    statuses = client.get("/coreapi/account/leadConfig?type=LEAD_STATUS", headers=headers)
    assert statuses.status_code == 200
    assert len(statuses.json()) == 21

    exp = client.get("/coreapi/expense/user/1", headers=headers)
    assert exp.status_code == 200
    assert exp.json()[0]["amount"] == 10000


def test_lead_conversion_to_project_and_smart_action(client: TestClient):
    headers = _auth_headers(client)

    created = client.post(
        "/crmapi/leads",
        headers=headers,
        json={"client_name": "Test Client", "phone": "+919999888877", "project_name": "Test Villa", "lead_value": 1500000},
    )
    assert created.status_code == 200
    lead_id = created.json()["id"]

    # Duplicate phone without override must be rejected
    dup = client.post(
        "/crmapi/leads",
        headers=headers,
        json={"client_name": "Dup Client", "phone": "+919999888877"},
    )
    assert dup.status_code == 400

    # Converting lead auto-creates a project
    conv = client.patch(f"/crmapi/leads/{lead_id}", headers=headers, json={"status": "Converted"})
    assert conv.status_code == 200
    projects = client.get("/crmapi/allProjects", headers=headers).json()
    assert any(p["leadId"] == lead_id for p in projects)

    # Smart Actions by Daizy creates real SQL task
    ai_res = client.post("/aicoreapi/smart-actions", headers=headers, json={"prompt": "Create task Inspect lighting layout"})
    assert ai_res.status_code == 200
    assert ai_res.json()["action"] == "task_created"


def test_quotation_math_and_half_day_leave_rule(client: TestClient):
    headers = _auth_headers(client)

    q = client.post(
        "/aicoreapi/quotations",
        headers=headers,
        json={
            "name": "Kitchen Estimate",
            "reference_number": "MAK1-TEST-001",
            "items": [{"room": "Kitchen", "item": "Base Cabinet", "unit": "Sq.Ft", "qty": 10, "rate": 2000}],
            "discount_amount": 0,
        },
    )
    assert q.status_code == 200
    assert q.json()["subtotal"] == 20000
    assert q.json()["taxAmount"] == 3600
    assert q.json()["totalAmount"] == 23600

    leave = client.post(
        "/coreapi/presence/leave",
        headers=headers,
        json={"request_type": "Leave Request", "leave_type": "Casual", "start_date": "2026-12-10", "end_date": "2026-12-15", "half_day": True, "reason": "Doctor visit"},
    )
    assert leave.status_code == 200
    assert leave.json()["daysCount"] == 0.5
