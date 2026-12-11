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


def test_users_roles_and_license_limits(client: TestClient):
    headers = _auth_headers(client)

    users = client.get("/crmapi/getAllUsers", headers=headers).json()
    assert len(users) == 12
    assert sum(1 for u in users if u["managerId"] == 1) == 1
    assert sum(1 for u in users if u["managerId"] == 2) == 4

    roles = client.get("/crmapi/getAllRoles", headers=headers).json()
    assert len(roles) == 13
    assert sum(1 for r in roles if not r["isGlobal"]) == 4
    assert sum(1 for r in roles if r["isGlobal"]) == 9

    catalog = client.get("/crmapi/permissionCatalog", headers=headers).json()
    assert len(catalog) == 25

    # Global role cannot be edited or deleted
    admin_role = next(r for r in roles if r["name"] == "Admin")
    assert client.patch(f"/crmapi/roles/{admin_role['id']}", headers=headers, json={"description": "hack"}).status_code == 403
    assert client.delete(f"/crmapi/roles/{admin_role['id']}", headers=headers).status_code == 403

    # Custom role CRUD
    created_role = client.post(
        "/crmapi/roles",
        headers=headers,
        json={"name": "QA Lead", "description": "QA", "permissions": ["dashboard.view", "tasks.all"]},
    )
    assert created_role.status_code == 200
    rid = created_role.json()["id"]
    assert client.patch(f"/crmapi/roles/{rid}", headers=headers, json={"description": "QA Updated"}).status_code == 200
    assert client.delete(f"/crmapi/roles/{rid}", headers=headers).status_code == 200

    # License limit (12/12 active) blocks new user until license purchased
    blocked = client.post(
        "/crmapi/users",
        headers=headers,
        json={"name": "Extra User", "email": "extra@one.hzylo.local", "role_name": "Sales Executive"},
    )
    assert blocked.status_code == 400

    assert client.post("/crmapi/users/buy-licenses?count=1", headers=headers).status_code == 200
    created_user = client.post(
        "/crmapi/users",
        headers=headers,
        json={"name": "Extra User", "email": "extra@one.hzylo.local", "role_name": "Sales Executive"},
    )
    assert created_user.status_code == 200

    # Self-deactivation guard
    assert client.patch("/crmapi/users/1/toggle", headers=headers).status_code == 400


def test_rbac_cross_module_enforcement(client: TestClient):
    # Create a lead assigned to Sales Executive (user 5: amit@one.hzylo.local)
    admin_headers = _auth_headers(client)
    client.post(
        "/crmapi/leads",
        headers=admin_headers,
        json={"client_name": "Amit Lead", "phone": "+919811223344", "assigned_to_id": 5, "sales_owner_id": 5},
    )

    login_res = client.post("/auth/login", json={"email": "amit@one.hzylo.local", "password": "hzylo123"})
    assert login_res.status_code == 200
    se_headers = {"Authorization": f"Bearer {login_res.json()['token']}"}

    # Sales Executive sees only own leads with masked phone numbers
    leads = client.get("/crmapi/allLeads", headers=se_headers).json()
    assert len(leads) >= 1
    assert all(l["assignedToId"] == 5 or l["salesOwnerId"] == 5 for l in leads)
    assert all("*" in l["phone"] for l in leads)
    assert any(l["clientName"] == "Amit Lead" and l["phone"] == "+9198******44" for l in leads)
    assert not any(l["clientName"] == "Aarav Deshpande" for l in leads)

    # Sales Executive gets 403 on user/role management and quotation/task delete
    assert client.post("/crmapi/roles", headers=se_headers, json={"name": "Forbidden Role"}).status_code == 403
    assert client.post("/crmapi/users", headers=se_headers, json={"name": "X", "email": "x@one.hzylo.local"}).status_code == 403
    assert client.delete("/aicoreapi/quotations/1", headers=se_headers).status_code == 403
    assert client.delete("/coreapi/tasks/1", headers=se_headers).status_code == 403


def test_lead_workspace_notes_duplicates_and_promote(client: TestClient):
    headers = _auth_headers(client)

    # Create primary lead and a duplicate lead (allow_multiple_phone=True)
    l1 = client.post(
        "/crmapi/leads",
        headers=headers,
        json={
            "client_name": "Rhea Kapoor",
            "phone": "+919876543210",
            "email": "rhea@example.com",
            "project_name": "Rhea Penthouse",
            "lead_value": 2800000,
            "city": "Pune",
            "state": "Maharashtra",
        },
    ).json()
    lid = l1["id"]

    l2 = client.post(
        "/crmapi/leads",
        headers=headers,
        json={
            "client_name": "Rhea Kapoor Dup",
            "phone": "+919876543210",
            "allow_multiple_phone": True,
            "project_name": "Rhea Studio",
        },
    ).json()

    # Update remark + full contact/project fields
    upd = client.patch(
        f"/crmapi/leads/{lid}",
        headers=headers,
        json={
            "latest_remark": "Client wants fluted oak TV unit",
            "budget": "20-30 L",
            "scope": "Full Turnkey",
            "rating": 5,
            "is_prospect": True,
        },
    )
    assert upd.status_code == 200
    assert upd.json()["latestRemark"] == "Client wants fluted oak TV unit"
    assert upd.json()["rating"] == 5

    # Add note that auto-creates a linked Task
    note_res = client.post(
        f"/crmapi/leads/{lid}/notes",
        headers=headers,
        json={
            "content": "Prepare 3D kitchen elevation for @Amit",
            "mentioned_user_ids": [5],
            "create_task": True,
            "task_priority": "High",
        },
    )
    assert note_res.status_code == 200
    created_task = note_res.json()["createdTask"]
    assert created_task["assigneeId"] == 5

    # Upload document linked to lead and add quotation linked to lead
    up = client.post(
        "/coreapi/resources/upload",
        headers=headers,
        data={"lead_id": str(lid), "description": "Floor plan PDF"},
        files={"file": ("floorplan.pdf", b"%PDF-1.4 sample", "application/pdf")},
    )
    assert up.status_code == 200
    assert up.json()["leadId"] == lid

    lead_docs = client.get(f"/coreapi/resources?lead_id={lid}", headers=headers).json()
    assert len(lead_docs) == 1
    assert lead_docs[0]["name"] == "floorplan.pdf"

    q_res = client.post(
        "/aicoreapi/quotations",
        headers=headers,
        json={
            "name": "Rhea BOQ",
            "source_type": "Leads",
            "source_id": lid,
            "source_name": "Rhea Kapoor",
            "reference_number": "MAK1-RHEA-01",
            "items": [{"room": "Living", "item": "Panelling", "unit": "Sq.Ft", "qty": 20, "rate": 1500}],
        },
    )
    assert q_res.status_code == 200
    assert len(client.get(f"/aicoreapi/quotations?source_type=Leads&source_id={lid}", headers=headers).json()) == 1

    # Welcome message + duplicates
    assert client.post(f"/crmapi/leads/{lid}/welcome", headers=headers).status_code == 200
    dups = client.get(f"/crmapi/leads/{lid}/duplicates", headers=headers).json()
    assert any(d["id"] == l2["id"] for d in dups)

    # Lead tasks filter
    lead_tasks = client.get(f"/coreapi/tasks?projectOrLeadType=Lead&projectOrLeadId={lid}", headers=headers).json()
    assert any(t["id"] == created_task["id"] for t in lead_tasks)

    # Full workspace payload
    ws = client.get(f"/crmapi/leads/{lid}", headers=headers).json()
    assert ws["lead"]["id"] == lid
    assert len(ws["tasks"]) >= 1
    assert len(ws["quotations"]) == 1
    assert len(ws["documents"]) == 1
    assert len(ws["duplicates"]) >= 1
    activity_types = {a["activityType"] for a in ws["activities"]}
    assert {"remark", "note", "welcome"}.issubset(activity_types)

    # Promote Lead -> Project
    promo = client.post(f"/crmapi/leads/{lid}/promote", headers=headers, json={"stage": "Designing"})
    assert promo.status_code == 200
    assert promo.json()["lead"]["status"] == "Converted"
    assert promo.json()["project"]["leadId"] == lid
    assert promo.json()["project"]["stage"] == "Designing"

    ws_after = client.get(f"/crmapi/leads/{lid}", headers=headers).json()
    assert any(a["activityType"] == "promotion" for a in ws_after["activities"])


def test_lead_insights_filters_and_followup_leaderboard(client: TestClient):
    headers = _auth_headers(client)

    # Dynamic lead filters on POST /crmapi/allLeads
    hot_leads = client.post("/crmapi/allLeads", headers=headers, json={"statusIn": ["Hot"]}).json()
    assert len(hot_leads) >= 1
    assert all(l["status"] == "Hot" for l in hot_leads)
    assert all("salesOwnerName" in l and "assignedToName" in l and "nextFollowUp" in l for l in hot_leads)

    # Insights dashboard with filters + teamBreakdown
    ins_all = client.post("/crmapi/lead-audit-dashboard", headers=headers, json={"range": "90d"}).json()
    assert ins_all["conversionAnalysis"]["received"] >= 16
    assert "byState" in ins_all["locationDistribution"]
    assert "byCity" in ins_all["locationDistribution"]
    assert len(ins_all["teamBreakdown"]) >= 6
    assert len(ins_all["conversionTrack"]) == 5
    assert len(ins_all["weeklyTrends"]) >= 1
    assert len(ins_all["monthlyTrends"]) >= 1

    ins_user5 = client.post("/crmapi/lead-audit-dashboard", headers=headers, json={"range": "90d", "userId": 5}).json()
    assert 1 <= ins_user5["conversionAnalysis"]["received"] < ins_all["conversionAnalysis"]["received"]

    # Follow-ups summary & leaderboard + PATCH + DELETE
    summary = client.get("/coreapi/follow-ups/summary", headers=headers).json()
    assert "myDayPlan" in summary
    assert "meetingSummary" in summary
    assert "callSummary" in summary
    assert len(summary["leaderboard"]) >= 4
    assert summary["callSummary"]["callLogsTotal"] >= 8

    # Non-admin Sales Executive must not receive team leaderboard
    se_login = client.post("/auth/login", json={"email": "amit@one.hzylo.local", "password": "hzylo123"})
    se_headers = {"Authorization": f"Bearer {se_login.json()['token']}"}
    se_summary = client.get("/coreapi/follow-ups/summary", headers=se_headers).json()
    assert se_summary["leaderboard"] == []

    # Create, update, and delete follow-up
    created_fu = client.post(
        "/coreapi/follow-ups",
        headers=headers,
        json={"lead_id": 1, "followup_type": "Meeting", "title": "Temp Review", "scheduled_date": "2026-12-15"},
    )
    assert created_fu.status_code == 200
    fid = created_fu.json()["id"]
    assert client.patch(f"/coreapi/follow-ups/{fid}", headers=headers, json={"status": "Done", "title": "Temp Review Done"}).status_code == 200
    assert client.delete(f"/coreapi/follow-ups/{fid}", headers=headers).status_code == 200


def test_sales_executive_phone_masking_across_modules(client: TestClient):
    import io
    from openpyxl import load_workbook

    admin_headers = _auth_headers(client)

    # Login as Sales Executive (Amit Verma, user 5)
    se_login = client.post("/auth/login", json={"email": "amit@one.hzylo.local", "password": "hzylo123"})
    se_headers = {"Authorization": f"Bearer {se_login.json()['token']}"}

    # 1. Leads (myLeads, allLeads, GET /leads/{id})
    my_leads = client.post("/crmapi/myLeads", headers=se_headers, json={}).json()
    assert len(my_leads) >= 1
    assert all("*" in l["phone"] for l in my_leads)
    lead_id = my_leads[0]["id"]

    ws = client.get(f"/crmapi/leads/{lead_id}", headers=se_headers).json()
    assert "*" in ws["lead"]["phone"]

    # 2. Follow-ups + Follow-up summary myDayPlan
    fups = client.get("/coreapi/follow-ups", headers=se_headers).json()
    assert len(fups) >= 1
    assert all("*" in f["leadPhone"] for f in fups if f["leadPhone"])

    summary = client.get("/coreapi/follow-ups/summary", headers=se_headers).json()
    for item in summary["myDayPlan"]["items"]:
        if item["leadPhone"]:
            assert "*" in item["leadPhone"]

    # 3. Call logs (with filter)
    clogs = client.get(f"/crmapi/call-logs?lead_id={lead_id}", headers=se_headers).json()
    assert all("*" in c["phone"] for c in clogs)

    # 4. Reports/lead
    rep = client.get("/crmapi/reports/lead", headers=se_headers).json()
    assert len(rep["rows"]) >= 1
    assert all("*" in row[2] for row in rep["rows"] if row[2])

    # 5. Insights scoped check: Sales Executive can view own, gets 403 for others
    assert client.post("/crmapi/lead-audit-dashboard", headers=se_headers, json={"userId": 5}).status_code == 200
    assert client.post("/crmapi/lead-audit-dashboard", headers=se_headers, json={"userId": 1}).status_code == 403

    # 6. Lead export with phone_masking + export permission
    role_res = client.post(
        "/crmapi/roles",
        headers=admin_headers,
        json={"name": "Masked Exporter", "permissions": ["sales.leads.all", "sales.leads.export", "sales.leads.phone_masking"]},
    )
    assert role_res.status_code == 200
    client.post("/crmapi/users/buy-licenses?count=1", headers=admin_headers)
    u_res = client.post(
        "/crmapi/users",
        headers=admin_headers,
        json={"name": "Exporter", "email": "exporter@one.hzylo.local", "role_name": "Masked Exporter"},
    )
    assert u_res.status_code == 200
    exp_login = client.post("/auth/login", json={"email": "exporter@one.hzylo.local", "password": "hzylo123"})
    exp_headers = {"Authorization": f"Bearer {exp_login.json()['token']}"}

    xlsx_res = client.get("/crmapi/leads/export", headers=exp_headers)
    assert xlsx_res.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx_res.content))
    rows = list(wb.active.iter_rows(values_only=True))[1:]
    assert len(rows) >= 1
    assert all("*" in str(r[2]) for r in rows if r[2])


def test_lead_bulk_import_template_roundtrip(client: TestClient):
    import io
    from openpyxl import load_workbook

    headers = _auth_headers(client)
    tmpl = client.get("/crmapi/leads/template", headers=headers)
    assert tmpl.status_code == 200

    wb = load_workbook(io.BytesIO(tmpl.content))
    assert wb.sheetnames == ["data"]
    rows = list(wb["data"].iter_rows(values_only=True))
    assert list(rows[0]) == [
        "Name", "Phone", "Email", "Description", "Project Name", "Remarks",
        "Tags", "Address", "Status", "Scope", "Rating", "Follow Up Date", "Project Type",
    ]
    assert rows[1][0] == "Aarav Mehta"
    assert rows[4][0] == "Remove these sample rows and fill your data."

    imp = client.post(
        "/crmapi/leads/import",
        headers=headers,
        files={"file": ("lead_bulk_import_template.xlsx", tmpl.content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert imp.status_code == 200
    assert imp.json()["imported"] == 2

    leads = client.post("/crmapi/allLeads", headers=headers, json={}).json()
    aarav = next(l for l in leads if l["clientName"] == "Aarav Mehta")
    assert aarav["phone"] == "+919876543210"
    assert aarav["rating"] == 4
    assert aarav["nextFollowUp"]["scheduledDate"] == "2026-08-10"


def test_followup_lifecycle_reschedule_complete_comments_and_lead_summary(client: TestClient):
    headers = _auth_headers(client)

    lead = client.post(
        "/crmapi/leads",
        headers=headers,
        json={"client_name": "Karan Malhotra", "phone": "+919822334455", "project_name": "Malhotra Loft"},
    ).json()
    lid = lead["id"]

    # Default reminder_minutes: 10 for Callback, 60 for Meeting
    cb = client.post(
        "/coreapi/follow-ups",
        headers=headers,
        json={"lead_id": lid, "followup_type": "Callback", "title": "Intro Call", "scheduled_date": "2020-01-10", "scheduled_time": "10:00"},
    )
    assert cb.status_code == 200
    assert cb.json()["reminderMinutes"] == 10
    assert cb.json()["leadProjectName"] == "Malhotra Loft"
    assert cb.json()["leadStatus"] == "Created"
    cb_id = cb.json()["id"]

    mtg = client.post(
        "/coreapi/follow-ups",
        headers=headers,
        json={"lead_id": lid, "followup_type": "Meeting", "title": "Site Visit", "scheduled_date": "2099-12-20", "scheduled_time": "15:00"},
    )
    assert mtg.status_code == 200
    assert mtg.json()["reminderMinutes"] == 60
    mtg_id = mtg.json()["id"]

    # allLeads exposes pendingFollowUpsCount, overdueFollowUpsCount, and followUpsSummary
    all_leads = client.post("/crmapi/allLeads", headers=headers, json={}).json()
    karan = next(l for l in all_leads if l["id"] == lid)
    assert karan["pendingFollowUpsCount"] == 2
    assert karan["overdueFollowUpsCount"] == 1
    assert [s["id"] for s in karan["followUpsSummary"]] == [cb_id, mtg_id]
    assert karan["followUpsSummary"][0]["reminderMinutes"] == 10

    # Reschedule callback -> records rescheduleHistory, keeps Pending, logs LeadActivity & Notification
    resched = client.post(
        f"/coreapi/follow-ups/{cb_id}/reschedule",
        headers=headers,
        json={"scheduled_date": "2099-12-22", "scheduled_time": "14:30", "reason": "Client requested", "note": "Travelling"},
    )
    assert resched.status_code == 200
    rj = resched.json()
    assert rj["status"] == "Pending"
    assert rj["scheduledDate"] == "2099-12-22"
    assert rj["scheduledTime"] == "14:30"
    assert rj["rescheduleCount"] == 1
    assert rj["rescheduleHistory"][0]["fromDate"] == "2020-01-10"
    assert rj["rescheduleHistory"][0]["toDate"] == "2099-12-22"
    assert rj["rescheduleHistory"][0]["reason"] == "Client requested"

    # Comment & attachment on follow-up
    c_res = client.post(f"/coreapi/follow-ups/{cb_id}/comments", headers=headers, json={"text": "Confirmed slot via WhatsApp"})
    assert c_res.status_code == 200
    assert any(c["text"] == "Confirmed slot via WhatsApp" for c in c_res.json()["comments"])

    a_res = client.post(
        f"/coreapi/follow-ups/{cb_id}/attachments",
        headers=headers,
        files={"file": ("brief.txt", b"kitchen moodboard notes", "text/plain")},
    )
    assert a_res.status_code == 200
    assert len(a_res.json()["attachments"]) == 1
    assert a_res.json()["attachments"][0]["name"] == "brief.txt"
    lead_docs = client.get(f"/coreapi/resources?lead_id={lid}", headers=headers).json()
    assert any(d["name"] == "brief.txt" for d in lead_docs)

    # Complete follow-up with add_to_lead_remark=True updates Lead.latestRemark + LeadActivity
    comp = client.post(
        f"/coreapi/follow-ups/{cb_id}/complete",
        headers=headers,
        json={"summary_note": "Client approved 2BHK modular scope", "add_to_lead_remark": True},
    )
    assert comp.status_code == 200
    cj = comp.json()
    assert cj["status"] == "Done"
    assert cj["completionNote"] == "Client approved 2BHK modular scope"
    assert any("Marked Done: Client approved 2BHK modular scope" in c["text"] for c in cj["comments"])

    ws = client.get(f"/crmapi/leads/{lid}", headers=headers).json()
    assert ws["lead"]["latestRemark"] == "Client approved 2BHK modular scope"
    assert ws["lead"]["pendingFollowUpsCount"] == 1
    assert any(a["activityType"] == "remark" and a["content"] == "Client approved 2BHK modular scope" for a in ws["activities"])
    assert any(a["activityType"] == "followup" and "Rescheduled Callback" in a["content"] for a in ws["activities"])

    ws_cb = next(f for f in ws["followUps"] if f["id"] == cb_id)
    assert ws_cb["rescheduleCount"] == 1
    assert len(ws_cb["rescheduleHistory"]) == 1
    assert len(ws_cb["comments"]) == 2
    assert len(ws_cb["attachments"]) == 1
    assert ws_cb["completionNote"] == "Client approved 2BHK modular scope"

    notifs = client.get("/coreapi/crm/notifications", headers=headers).json()
    assert any(n["link"] == f"/leadConfig/{lid}?tab=details&subtab=followups" for n in notifs)


def test_estimate_quotation_math_price_lock_clone_and_xlsx_export(client: TestClient):
    import io
    from openpyxl import load_workbook

    headers = _auth_headers(client)

    # Templates endpoint returns canonicalRoomOrder + 2BHK & 3BHK templates
    tpl_res = client.get("/aicoreapi/boq-templates", headers=headers)
    assert tpl_res.status_code == 200
    tpl_data = tpl_res.json()
    assert tpl_data["canonicalRoomOrder"][0] == "ENTRANCE"
    assert tpl_data["canonicalRoomOrder"][-1] == "OTHER ITEMS"
    assert len(tpl_data["templates"]["2BHK"]) > 20
    assert any(it["room"] == "GUEST BEDROOM" for it in tpl_data["templates"]["3BHK"])
    assert any(it["room"] == "DRY BALCONY" for it in tpl_data["templates"]["3BHK"])

    # POST /aicoreapi/quotations with template="3BHK" sets canonical roomOrder and hydrates live MasterData IDs & rates
    tpl_quote = client.post(
        "/aicoreapi/quotations",
        headers=headers,
        json={
            "name": "3BHK Template Quote",
            "quotation_type": "Modular",
            "pricing_mode": "estimate",
            "template": "3BHK",
            "reference_number": "MAK1-TPL-3BHK",
        },
    )
    assert tpl_quote.status_code == 200
    tq = tpl_quote.json()
    assert tq["roomOrder"][0] == "ENTRANCE"
    assert tq["roomOrder"][-1] == "OTHER ITEMS"
    assert "GUEST BEDROOM" in tq["roomOrder"]
    assert any(it.get("master_item_id") and it.get("uid") for it in tq["items"])

    master_items = client.get("/aicoreapi/boq-master", headers=headers).json()["items"]
    tv_master = next(m for m in master_items if m["pricingType"] == "Rate" and m["rate"] > 0)

    # Estimate-mode quote with Rate, Width*Height, Fixed, and At Actual items
    res = client.post(
        "/aicoreapi/quotations",
        headers=headers,
        json={
            "name": "Pune 3BHK Estimate",
            "quotation_type": "Modular",
            "pricing_mode": "estimate",
            "reference_number": "MAK1-EST-100",
            "room_order": ["KITCHEN", "LIVING AREA", "ENTRANCE"],
            "items": [
                {"room": "LIVING AREA", "item": "TV UNIT", "item_type": "LAMINATE", "pricing_type": "Rate", "master_item_id": tv_master["id"], "width": 10, "height": 8, "rate": 1000},
                {"room": "KITCHEN", "item": "TALL UNIT", "item_type": "PLY", "pricing_type": "Rate", "qty": 5, "rate": 2000},
                {"room": "SERVICES", "item": "DEEP CLEANING", "item_type": "FULL FLAT", "pricing_type": "Fixed", "fixed_amount": 10000},
                {"room": "ENTRANCE", "item": "NAME PLATE", "item_type": "CUSTOM", "pricing_type": "At Actual", "amount": 0},
                {"room": "OTHER ITEMS", "item": "FLOOR GUARD", "item_type": "3 BHK", "pricing_type": "Fixed", "fixed_amount": 0},
            ],
        },
    )
    assert res.status_code == 200
    q = res.json()
    # 10*8*1000=80000 + 5*2000=10000 + Fixed 10000 + AtActual 0 = 100000
    assert q["pricingMode"] == "estimate"
    assert q["pricesLocked"] is False
    assert q["roomOrder"] == ["KITCHEN", "LIVING AREA", "ENTRANCE"]
    assert all(it.get("uid") for it in q["items"])
    assert q["subtotal"] == 100000.0
    assert q["designingFeePct"] == 5.0
    assert q["designingFeeAmount"] == 5000.0
    assert q["otherChargesPct"] == 9.0
    assert q["otherChargesAmount"] == 9000.0
    assert q["finalBeforeDiscount"] == 114000.0
    assert q["taxPct"] == 0.0
    assert q["taxAmount"] == 0.0
    assert q["totalAmount"] == 114000.0
    assert len(q["paymentSlabs"]) == 6
    assert round(sum(s["amount"] for s in q["paymentSlabs"]), 2) == q["totalAmount"]
    assert len(q["materialSpecs"]) == 6
    assert "Make My Interiors" in q["termsText"] or "Quotation" in q["termsText"]

    # Duplicate reference_number rejected cleanly with 409
    dup = client.post("/aicoreapi/quotations", headers=headers, json={"name": "Dup", "reference_number": "MAK1-EST-100"})
    assert dup.status_code == 409

    # Lock prices -> stamps pricesLockedAt, pricesLockedByName, and per-item rate_locked=True
    locked = client.patch(f"/aicoreapi/quotations/{q['id']}", headers=headers, json={"prices_locked": True})
    assert locked.status_code == 200
    lq = locked.json()
    assert lq["pricesLocked"] is True
    assert lq["pricesLockedAt"]
    assert lq["pricesLockedByName"]
    assert all(it["rate_locked"] is True and it["rate_locked_by_name"] == lq["pricesLockedByName"] for it in lq["items"])

    # Admin updates MasterData rate in DB
    upd_master = client.patch(f"/aicoreapi/boq-master/{tv_master['id']}", headers=headers, json={"rate": 9999.0})
    assert upd_master.status_code == 200

    # Editing locked v1: tampered rate on locked item keeps locked rate; removing locked item succeeds; new item picks up live rate
    tv_item = dict(lq["items"][0], rate=5555.0)
    tall_item = dict(lq["items"][1])
    nameplate_item = dict(lq["items"][3])
    other_item = dict(lq["items"][4])
    new_master_item = {
        "room": "MASTER BEDROOM",
        "item": tv_master["itemName"],
        "item_type": tv_master["itemType"],
        "pricing_type": "Rate",
        "master_item_id": tv_master["id"],
        "qty": 2,
        "rate": 1000.0,
    }
    edit_v1 = client.patch(
        f"/aicoreapi/quotations/{q['id']}",
        headers=headers,
        json={"items": [tv_item, tall_item, nameplate_item, other_item, new_master_item]},
    )
    assert edit_v1.status_code == 200
    v1_after = edit_v1.json()
    v1_tv = next(it for it in v1_after["items"] if it["uid"] == tv_item["uid"])
    v1_new = next(it for it in v1_after["items"] if it["room"] == "MASTER BEDROOM")
    assert v1_tv["rate"] == 1000.0
    assert v1_tv["rate_locked"] is True
    assert not any(it["item"] == "DEEP CLEANING" for it in v1_after["items"])
    assert v1_new["rate"] == 9999.0
    assert v1_new["rate_locked"] is False

    # Re-locking preserves original header pricesLockedAt while locking newly added items
    relock = client.patch(f"/aicoreapi/quotations/{q['id']}", headers=headers, json={"prices_locked": True})
    assert relock.status_code == 200
    assert relock.json()["pricesLockedAt"] == lq["pricesLockedAt"]
    assert next(it for it in relock.json()["items"] if it["room"] == "MASTER BEDROOM")["rate_locked"] is True

    # Clone version -> version 2, unlocked metadata, preserves room_order and per-item rate locks
    cloned = client.post(f"/aicoreapi/quotations/{q['id']}/clone-version", headers=headers)
    assert cloned.status_code == 200
    q2 = cloned.json()
    assert q2["version"] == 2
    assert q2["referenceNumber"] == "MAK1-EST-100-V2"
    assert q2["parentQuotationId"] == q["id"]
    assert q2["pricesLocked"] is False
    assert q2["roomOrder"] == ["KITCHEN", "LIVING AREA", "ENTRANCE"]
    q2_tv = next(it for it in q2["items"] if it["uid"] == tv_item["uid"])
    assert q2_tv["rate_locked"] is True
    assert q2_tv["rate"] == 1000.0

    # Editing cloned v2: tampered rate on locked item still keeps 1000.0; adding new master item gets live 9999.0; discount applies cleanly
    q2_tampered = [
        dict(q2_tv, rate=7777.0),
        dict(next(it for it in q2["items"] if it["item"] == "TALL UNIT")),
        {"room": "KIDS BEDROOM", "item": tv_master["itemName"], "item_type": tv_master["itemType"], "pricing_type": "Rate", "master_item_id": tv_master["id"], "qty": 1, "rate": 500.0},
    ]
    disc_res = client.patch(
        f"/aicoreapi/quotations/{q2['id']}",
        headers=headers,
        json={"items": q2_tampered, "discount_pct": 10.0},
    )
    assert disc_res.status_code == 200
    q2_after = disc_res.json()
    assert next(it for it in q2_after["items"] if it["uid"] == tv_item["uid"])["rate"] == 1000.0
    assert next(it for it in q2_after["items"] if it["room"] == "KIDS BEDROOM")["rate"] == 9999.0
    # 80000 + 10000 + 9999 = 99999 subtotal; +5% (4999.95) +9% (8999.91) = 113998.86; 10% disc = 11399.89
    assert q2_after["subtotal"] == 99999.0
    assert q2_after["discountAmount"] == round(q2_after["finalBeforeDiscount"] * 0.10, 2)

    # Restore MasterData rate so subsequent tests see clean catalog state
    client.patch(f"/aicoreapi/boq-master/{tv_master['id']}", headers=headers, json={"rate": tv_master["rate"]})

    # Export .xlsx Estimate workbook respects custom room_order -> canonical -> OTHER ITEMS last
    client.patch(
        f"/aicoreapi/quotations/{q['id']}",
        headers=headers,
        json={"room_order": ["KITCHEN", "ENTRANCE"]},
    )
    exp = client.get(f"/aicoreapi/quotations/{q['id']}/export", headers=headers)
    assert exp.status_code == 200
    wb = load_workbook(io.BytesIO(exp.content))
    assert "Estimate" in wb.sheetnames
    rows_vals = [row[0] for row in wb["Estimate"].iter_rows(values_only=True) if row and row[0]]
    room_positions = [rows_vals.index(rm) for rm in ["KITCHEN", "ENTRANCE", "LIVING AREA", "MASTER BEDROOM", "OTHER ITEMS"]]
    assert room_positions == sorted(room_positions)
    flat_text = "\n".join(str(cell) for row in wb["Estimate"].iter_rows(values_only=True) for cell in row if cell is not None)
    assert "Make My Interiors" in flat_text
    assert "Finalised Amount" in flat_text
    assert "MATERIAL SPECIFICATION" in flat_text
    assert "PAYMENT SLAB" in flat_text

    # Quotation Summary endpoint returns full structured widgets
    summary = client.get("/aicoreapi/quotation/summary/THREE_MONTHS", headers=headers)
    assert summary.status_code == 200
    sj = summary.json()
    assert "dateRange" in sj and "authors" in sj
    assert sj["quotationPerformanceSummary"]["totalCreated"] >= 3
    assert len(sj["quotationPipelineSummary"]) == 5
    assert "buckets" in sj["quotationValueDistribution"]
    assert "rows" in sj["revenueAnalysis"]


def test_boq_master_rbac_and_custom_item_request_approval(client: TestClient):
    admin_headers = _auth_headers(client)
    se_login = client.post("/auth/login", json={"email": "amit@one.hzylo.local", "password": "hzylo123"})
    assert se_login.status_code == 200
    se_headers = {"Authorization": f"Bearer {se_login.json()['token']}"}

    # Seeded 316 BOQ master items readable by all authenticated users
    catalog = client.get("/aicoreapi/boq-master", headers=se_headers)
    assert catalog.status_code == 200
    assert len(catalog.json()["items"]) == 316

    # Sales Executive blocked (403) from MasterData CRUD
    assert client.post("/aicoreapi/boq-master", headers=se_headers, json={"item_name": "TEST ITEM", "item_type": "T1", "rate": 500}).status_code == 403
    first_id = catalog.json()["items"][0]["id"]
    assert client.patch(f"/aicoreapi/boq-master/{first_id}", headers=se_headers, json={"rate": 999}).status_code == 403
    assert client.delete(f"/aicoreapi/boq-master/{first_id}", headers=se_headers).status_code == 403

    # Sales Executive submits custom BOQ Master request
    req_res = client.post(
        "/aicoreapi/boq-master/requests",
        headers=se_headers,
        json={
            "item_name": "ACOUSTIC SLAT PANEL",
            "item_type": "FELT + OAK VENEER",
            "specification": "18mm acoustic PET felt backing with fluted oak slats",
            "pricing_type": "Rate",
            "rate": 1450.0,
            "reason": "Client requested home theatre acoustic treatment",
        },
    )
    assert req_res.status_code == 200
    req_id = req_res.json()["id"]
    assert req_res.json()["status"] == "Pending"

    # Sales Executive cannot approve own/any request (403)
    assert client.post(f"/aicoreapi/boq-master/requests/{req_id}/approve", headers=se_headers).status_code == 403
    assert client.post(f"/aicoreapi/boq-master/requests/{req_id}/reject", headers=se_headers).status_code == 403

    # Admin approves request -> item appears in GET /aicoreapi/boq-master
    app_res = client.post(
        f"/aicoreapi/boq-master/requests/{req_id}/approve",
        headers=admin_headers,
        json={"review_note": "Approved for standard catalog"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["request"]["status"] == "Approved"
    assert app_res.json()["masterItem"]["itemName"] == "ACOUSTIC SLAT PANEL"

    filtered = client.get("/aicoreapi/boq-master?q=ACOUSTIC", headers=se_headers).json()
    assert any(it["itemName"] == "ACOUSTIC SLAT PANEL" and it["rate"] == 1450.0 for it in filtered["items"])

    # Admin MasterData CRUD works (200)
    created_m = client.post(
        "/aicoreapi/boq-master",
        headers=admin_headers,
        json={"item_name": "ADMIN CUSTOM ITEM", "item_type": "BRASS INLAY", "pricing_type": "Fixed", "fixed_amount": 7500},
    )
    assert created_m.status_code == 200
    mid = created_m.json()["id"]
    assert client.patch(f"/aicoreapi/boq-master/{mid}", headers=admin_headers, json={"fixed_amount": 8200}).json()["fixedAmount"] == 8200.0
    assert client.delete(f"/aicoreapi/boq-master/{mid}", headers=admin_headers).status_code == 200


def test_quotation_share_accept_and_create_contract_pipeline(client: TestClient):
    headers = _auth_headers(client)

    lead = client.post(
        "/crmapi/leads",
        headers=headers,
        json={"client_name": "Aditi Kulkarni", "phone": "+919822990011", "project_name": "Kulkarni 2BHK", "city": "Pune", "state": "Maharashtra"},
    ).json()
    lid = lead["id"]

    q = client.post(
        "/aicoreapi/quotations",
        headers=headers,
        json={
            "name": "Kulkarni 2BHK Full Estimate",
            "source_type": "Leads",
            "source_id": lid,
            "pricing_mode": "estimate",
            "reference_number": "MAK1-KULK-01",
            "items": [
                {"room": "LIVING AREA", "item": "TV UNIT", "pricing_type": "Rate", "width": 10, "height": 10, "rate": 1000},
            ],
        },
    ).json()
    qid = q["id"]
    # 100000 + 5000 + 9000 = 114000
    assert q["totalAmount"] == 114000.0

    # Share with Client -> locks prices and moves to Under Negotiation
    shared = client.post(f"/aicoreapi/quotations/{qid}/share", headers=headers)
    assert shared.status_code == 200
    assert shared.json()["pricesLocked"] is True
    assert shared.json()["status"] == "Under Negotiation"

    # Accepted By Client -> updates Lead value
    acc = client.patch(f"/aicoreapi/quotations/{qid}", headers=headers, json={"status": "Accepted By Client"})
    assert acc.status_code == 200
    assert acc.json()["status"] == "Accepted By Client"

    # Create Contract -> creates Project, converts Lead, generates 6 ProjectPayment receivable slabs
    contract = client.post(f"/aicoreapi/quotations/{qid}/create-contract", headers=headers)
    assert contract.status_code == 200
    cj = contract.json()
    assert cj["quotation"]["status"] == "Contract Created"
    assert cj["createdPaymentsCount"] == 6
    pid = cj["projectId"]
    assert cj["quotation"]["contractProjectId"] == pid

    # Lead workspace reflects Converted Lead, rich quotation dict, and promotion activity
    ws = client.get(f"/crmapi/leads/{lid}", headers=headers).json()
    assert ws["lead"]["status"] == "Converted"
    assert ws["lead"]["leadValue"] == 114000.0
    assert ws["quotations"][0]["pricingMode"] == "estimate"
    assert len(ws["quotations"][0]["paymentSlabs"]) == 6
    assert any(a["activityType"] == "promotion" for a in ws["activities"])

    # ProjectPayments match the 6 quotation Payment Slabs
    payments = client.get("/coreapi/financial/transactions?tx_type=Receivable", headers=headers).json()
    slab_payments = [p for p in payments if p["projectId"] == pid and p["referenceNo"] == "MAK1-KULK-01"]
    assert len(slab_payments) == 6
    assert round(sum(p["amount"] for p in slab_payments), 2) == 114000.0
