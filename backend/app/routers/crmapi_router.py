from __future__ import annotations

import json
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user, hash_password
from ..db import get_db
from ..models import (
    AttendanceRecord,
    CallLog,
    ConfigOption,
    Inspiration,
    Lead,
    Organization,
    Project,
    ProjectPayment,
    Role,
    User,
    UserGroup,
    Vendor,
)
from ..services import dispatch_webhooks, export_xlsx_bytes, parse_tabular_upload, save_upload

router = APIRouter(prefix="/crmapi", tags=["crmapi"])


def _lead_dict(l: Lead, users_map: dict[int, str]) -> dict[str, Any]:
    return {
        "id": l.id,
        "clientName": l.client_name,
        "phone": l.phone,
        "countryCode": l.country_code,
        "email": l.email,
        "role": l.role,
        "alternateContacts": json.loads(l.alternate_contacts_json or "[]"),
        "allowMultiplePhone": l.allow_multiple_phone,
        "projectName": l.project_name,
        "salesOwnerId": l.sales_owner_id,
        "salesOwnerName": users_map.get(l.sales_owner_id or 0, ""),
        "assignedToId": l.assigned_to_id,
        "assignedToName": users_map.get(l.assigned_to_id or 0, ""),
        "status": l.status,
        "budget": l.budget,
        "scope": l.scope,
        "projectType": l.project_type,
        "tentativeStartDate": l.tentative_start_date,
        "financialYear": l.financial_year,
        "description": l.description,
        "latestRemark": l.latest_remark,
        "source": l.source,
        "metaDetails": l.meta_details,
        "tags": json.loads(l.tags_json or "[]"),
        "taxIds": json.loads(l.tax_ids_json or "[]"),
        "rating": l.rating,
        "isProspect": l.is_prospect,
        "clientPortalEnabled": l.client_portal_enabled,
        "leadValue": l.lead_value,
        "city": l.city,
        "state": l.state,
        "country": l.country,
        "createdAt": l.created_at.strftime("%Y-%m-%d") if l.created_at else "",
        "updatedAt": l.updated_at.strftime("%Y-%m-%d") if l.updated_at else "",
    }


def _project_dict(p: Project, users_map: dict[int, str]) -> dict[str, Any]:
    assigned_ids = json.loads(p.assigned_to_ids_json or "[]")
    return {
        "id": p.id,
        "leadId": p.lead_id,
        "clientName": p.client_name,
        "phone": p.phone,
        "email": p.email,
        "role": p.role,
        "projectName": p.project_name,
        "stage": p.stage,
        "progress": p.progress,
        "projectOwnerId": p.project_owner_id,
        "projectOwnerName": users_map.get(p.project_owner_id or 0, ""),
        "assignedToIds": assigned_ids,
        "assignedToNames": [users_map.get(uid, "") for uid in assigned_ids if uid in users_map],
        "salesOwnerId": p.sales_owner_id,
        "salesOwnerName": users_map.get(p.sales_owner_id or 0, ""),
        "budget": p.budget,
        "scope": p.scope,
        "projectType": p.project_type,
        "tentativeStartDate": p.tentative_start_date,
        "handoverDate": p.handover_date,
        "promotionDate": p.promotion_date,
        "financialYear": p.financial_year,
        "description": p.description,
        "latestRemark": p.latest_remark,
        "source": p.source,
        "tags": json.loads(p.tags_json or "[]"),
        "projectValue": p.project_value,
        "estimatedExpenses": p.estimated_expenses,
        "isDelayed": p.is_delayed,
        "city": p.city,
        "state": p.state,
        "createdAt": p.created_at.strftime("%Y-%m-%d") if p.created_at else "",
    }


@router.get("/accountLicense")
@router.get("/account/numberOfUserLicense")
def account_license(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.query(Organization).first()
    active_count = db.query(User).filter_by(is_active=True).count()
    purchased = max(org.purchased_licenses, active_count)
    return {"purchasedLicenses": purchased, "activeUsers": active_count, "unusedLicenses": purchased - active_count, "plan": org.plan}


@router.get("/getAccType")
def get_acc_type(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.query(Organization).first()
    return {"plan": org.plan, "organizationName": org.name}


@router.get("/getAllRoles")
def get_all_roles(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [{"id": r.id, "name": r.name, "description": r.description, "permissions": json.loads(r.permissions_json or "[]")} for r in db.query(Role).all()]


class RoleCreate(BaseModel):
    name: str
    description: str = ""


@router.post("/roles")
def create_role(body: RoleCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = Role(name=body.name, description=body.description)
    db.add(r)
    db.commit()
    db.refresh(r)
    return {"id": r.id, "name": r.name, "description": r.description}


@router.get("/groups")
def list_groups(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [{"id": g.id, "name": g.name, "memberIds": json.loads(g.member_ids_json or "[]")} for g in db.query(UserGroup).all()]


class GroupCreate(BaseModel):
    name: str
    member_ids: list[int] = []


@router.post("/groups")
def create_group(body: GroupCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    g = UserGroup(name=body.name, member_ids_json=json.dumps(body.member_ids))
    db.add(g)
    db.commit()
    db.refresh(g)
    return {"id": g.id, "name": g.name}


@router.get("/isUserActive")
def is_user_active(user: User = Depends(get_current_user)):
    return {"active": user.is_active}


@router.get("/getAllUsers")
@router.get("/getActiveUsers")
@router.get("/allUsersForAccount")
def list_users(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users = db.query(User).all()
    umap = {u.id: u.name for u in users}
    return [
        {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "phone": u.phone,
            "dob": u.dob,
            "roleName": u.role_name,
            "managerId": u.manager_id,
            "managerName": umap.get(u.manager_id or 0, "—"),
            "isActive": u.is_active,
            "lastActiveAt": u.last_active_at.isoformat() if u.last_active_at else None,
        }
        for u in users
    ]


class UserCreate(BaseModel):
    name: str
    email: str
    phone: str = ""
    dob: str = ""
    role_name: str = "Sales"
    manager_id: Optional[int] = 1
    password: str = "hzylo123"


@router.post("/users")
def create_user(body: UserCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if db.query(User).filter_by(email=body.email.strip()).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    u = User(
        name=body.name,
        email=body.email.strip(),
        phone=body.phone,
        dob=body.dob,
        role_name=body.role_name,
        manager_id=body.manager_id,
        password_hash=hash_password(body.password),
    )
    db.add(u)
    org = db.query(Organization).first()
    active_cnt = db.query(User).filter_by(is_active=True).count() + 1
    if active_cnt > org.purchased_licenses:
        org.purchased_licenses = active_cnt
    db.commit()
    db.refresh(u)
    return {"id": u.id, "name": u.name}


@router.patch("/users/{uid}/toggle")
def toggle_user(uid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    target = db.get(User, uid)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    target.is_active = not target.is_active
    db.commit()
    return {"isActive": target.is_active}


@router.post("/users/buy-licenses")
def buy_licenses(count: int = 5, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.query(Organization).first()
    org.purchased_licenses += max(1, count)
    db.commit()
    return {"purchasedLicenses": org.purchased_licenses}


@router.get("/user-profile")
def get_user_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    org = db.query(Organization).first()
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "phone": user.phone,
        "dob": user.dob,
        "firstTimeLogin": user.first_time_login,
        "roleName": user.role_name,
        "is_two_factor_enabled": user.two_factor_enabled,
        "two_factor_options": ["TOTP Authenticator"],
        "googleCalendarIntegrated": user.google_calendar_integrated,
        "googleCalendarEmail": user.google_calendar_email,
        "deviceNotifications": user.device_notifications,
        "cookieConsent": json.loads(user.cookie_consent_json or "{}"),
        "organizationPlan": org.plan,
    }


class ProfilePatch(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    dob: Optional[str] = None
    google_calendar_integrated: Optional[bool] = None
    google_calendar_email: Optional[str] = None
    device_notifications: Optional[bool] = None
    cookie_consent: Optional[dict[str, bool]] = None


@router.patch("/user-profile")
def update_user_profile(body: ProfilePatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    data = body.model_dump(exclude_none=True)
    if "cookie_consent" in data:
        user.cookie_consent_json = json.dumps(data.pop("cookie_consent"))
    for k, v in data.items():
        setattr(user, k, v)
    db.commit()
    return get_user_profile(user, db)


# --- Leads & Insights ---
@router.post("/allLeads")
@router.get("/allLeads")
def get_all_leads(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    leads = db.query(Lead).order_by(Lead.id.desc()).all()
    return [_lead_dict(l, users_map) for l in leads]


@router.post("/myLeads")
def get_my_leads(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    leads = db.query(Lead).filter((Lead.assigned_to_id == user.id) | (Lead.sales_owner_id == user.id)).order_by(Lead.id.desc()).all()
    return [_lead_dict(l, users_map) for l in leads]


class LeadCreate(BaseModel):
    client_name: str
    phone: str
    country_code: str = "+91"
    email: str = ""
    role: str = "Owner"
    alternate_contacts: list[dict[str, str]] = []
    allow_multiple_phone: bool = False
    project_name: str = ""
    sales_owner_id: Optional[int] = None
    assigned_to_id: Optional[int] = None
    status: str = "Created"
    budget: str = ""
    scope: str = ""
    project_type: str = "Residential"
    tentative_start_date: str = ""
    financial_year: str = "2026-27"
    description: str = ""
    latest_remark: str = ""
    source: str = "Website"
    meta_details: str = ""
    tags: list[str] = []
    tax_ids: list[str] = []
    rating: int = 0
    is_prospect: bool = False
    client_portal_enabled: bool = True
    lead_value: float = 0.0
    city: str = "Pune"
    state: str = "Maharashtra"
    country: str = "India"


@router.post("/leads")
def create_lead(body: LeadCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not body.allow_multiple_phone and db.query(Lead).filter_by(phone=body.phone).first():
        raise HTTPException(status_code=400, detail="Lead with this phone already exists (enable 'Allow multiple leads with same phone' to override)")
    l = Lead(
        client_name=body.client_name,
        phone=body.phone,
        country_code=body.country_code,
        email=body.email,
        role=body.role,
        alternate_contacts_json=json.dumps(body.alternate_contacts),
        allow_multiple_phone=body.allow_multiple_phone,
        project_name=body.project_name,
        sales_owner_id=body.sales_owner_id or user.id,
        assigned_to_id=body.assigned_to_id or user.id,
        status=body.status,
        budget=body.budget,
        scope=body.scope,
        project_type=body.project_type,
        tentative_start_date=body.tentative_start_date,
        financial_year=body.financial_year,
        description=body.description,
        latest_remark=body.latest_remark,
        source=body.source,
        meta_details=body.meta_details,
        tags_json=json.dumps(body.tags),
        tax_ids_json=json.dumps(body.tax_ids),
        rating=body.rating,
        is_prospect=body.is_prospect,
        client_portal_enabled=body.client_portal_enabled,
        lead_value=body.lead_value,
        city=body.city,
        state=body.state,
        country=body.country,
    )
    db.add(l)
    db.commit()
    db.refresh(l)
    dispatch_webhooks(db, "lead.created", {"id": l.id, "clientName": l.client_name, "status": l.status})
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _lead_dict(l, users_map)


class LeadPatch(BaseModel):
    status: Optional[str] = None
    assigned_to_id: Optional[int] = None
    latest_remark: Optional[str] = None
    lead_value: Optional[float] = None
    rating: Optional[int] = None
    is_prospect: Optional[bool] = None
    budget: Optional[str] = None
    scope: Optional[str] = None


@router.patch("/leads/{lid}")
def update_lead(lid: int, body: LeadPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    l = db.get(Lead, lid)
    if not l:
        raise HTTPException(status_code=404, detail="Lead not found")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(l, k, v)
    db.commit()
    db.refresh(l)
    if body.status == "Converted" and not db.query(Project).filter_by(lead_id=l.id).first():
        proj = Project(
            lead_id=l.id, client_name=l.client_name, phone=l.phone, email=l.email,
            project_name=l.project_name or f"{l.client_name} Interior", stage="Planning",
            project_owner_id=l.assigned_to_id or user.id, sales_owner_id=l.sales_owner_id or user.id,
            budget=l.budget, scope=l.scope, project_type=l.project_type, project_value=l.lead_value,
            city=l.city, state=l.state, latest_remark="Converted from Lead",
        )
        db.add(proj)
        db.commit()
    dispatch_webhooks(db, "lead.updated", {"id": l.id, "status": l.status})
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _lead_dict(l, users_map)


@router.delete("/leads/{lid}")
def delete_lead(lid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    l = db.get(Lead, lid)
    if l:
        db.delete(l)
        db.commit()
    return {"ok": True}


@router.get("/leads/export")
def export_leads(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    rows = [
        [l.id, l.client_name, l.phone, l.email, l.project_name, l.status, l.source, l.budget, l.lead_value, users_map.get(l.assigned_to_id or 0, ""), l.latest_remark]
        for l in db.query(Lead).order_by(Lead.id.desc()).all()
    ]
    data = export_xlsx_bytes("Leads", ["ID", "Client Name", "Phone", "Email", "Project Name", "Status", "Source", "Budget", "Lead Value", "Assigned To", "Latest Remark"], rows)
    return Response(content=data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": 'attachment; filename="hzylo-leads.xlsx"'})


@router.get("/leads/template")
def lead_import_template():
    data = export_xlsx_bytes("LeadImportTemplate", ["client_name", "phone", "email", "project_name", "source", "budget", "city"], [["Sample Client", "+919800011223", "client@example.com", "Sample 3BHK", "Website", "10-20 L", "Pune"]])
    return Response(content=data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": 'attachment; filename="hzylo-lead-import-template.xlsx"'})


@router.post("/leads/import")
async def import_leads_bulk(file: UploadFile = File(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    content = await file.read()
    rows = parse_tabular_upload(file.filename or "leads.csv", content)
    created = 0
    for r in rows:
        cname = r.get("client_name") or r.get("client name") or r.get("name")
        phone = r.get("phone") or r.get("client_number")
        if not cname or not phone:
            continue
        db.add(Lead(
            client_name=cname, phone=phone, email=r.get("email", ""),
            project_name=r.get("project_name") or r.get("project name") or "",
            source=r.get("source") or "Website", budget=r.get("budget") or "",
            city=r.get("city") or "Pune", assigned_to_id=user.id, sales_owner_id=user.id,
        ))
        created += 1
    db.commit()
    return {"imported": created}


@router.post("/lead-audit-dashboard")
def lead_insights(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    leads = db.query(Lead).all()
    total = len(leads)
    converted = sum(1 for l in leads if l.status == "Converted")
    lost = sum(1 for l in leads if l.status == "Lost")
    junk = sum(1 for l in leads if l.status == "Junk")
    unassigned = sum(1 for l in leads if not l.assigned_to_id)
    by_source = Counter(l.source or "Other" for l in leads)
    by_city = Counter(l.city or "Unknown" for l in leads)
    by_status = Counter(l.status for l in leads)
    val_by_status: dict[str, float] = {}
    for l in leads:
        val_by_status[l.status] = val_by_status.get(l.status, 0.0) + float(l.lead_value or 0.0)
    return {
        "conversionAnalysis": {
            "unassignedLeads": unassigned,
            "received": total,
            "converted": converted,
            "lost": lost,
            "junk": junk,
            "conversionRate": round((converted / total) * 100, 1) if total else 0.0,
        },
        "weeklyTrends": [{"label": "Week 1", "count": max(1, total // 4)}, {"label": "Week 2", "count": max(1, total // 3)}, {"label": "Week 3", "count": max(1, total // 4)}, {"label": "Week 4", "count": total}],
        "sourceOverview": [{"source": k, "count": v} for k, v in by_source.most_common()],
        "locationDistribution": [{"city": k, "count": v} for k, v in by_city.most_common()],
        "funnelStages": [{"stage": k, "count": v, "value": val_by_status.get(k, 0.0)} for k, v in by_status.most_common()],
    }


# --- Projects & Insights ---
@router.post("/allProjects")
@router.get("/allProjects")
def get_all_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [_project_dict(p, users_map) for p in db.query(Project).order_by(Project.id.desc()).all()]


class ProjectCreate(BaseModel):
    client_name: str
    phone: str = ""
    email: str = ""
    role: str = "Owner"
    project_name: str
    stage: str = "Planning"
    progress: float = 0.0
    project_owner_id: Optional[int] = None
    assigned_to_ids: list[int] = []
    sales_owner_id: Optional[int] = None
    budget: str = ""
    scope: str = ""
    project_type: str = "Residential"
    tentative_start_date: str = ""
    handover_date: str = ""
    financial_year: str = "2026-27"
    description: str = ""
    latest_remark: str = ""
    source: str = "Website"
    tags: list[str] = []
    project_value: float = 0.0
    estimated_expenses: float = 0.0
    city: str = "Pune"
    state: str = "Maharashtra"


@router.post("/projects")
def create_project(body: ProjectCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = Project(
        client_name=body.client_name,
        phone=body.phone,
        email=body.email,
        role=body.role,
        project_name=body.project_name,
        stage=body.stage,
        progress=body.progress,
        project_owner_id=body.project_owner_id or user.id,
        assigned_to_ids_json=json.dumps(body.assigned_to_ids or [user.id]),
        sales_owner_id=body.sales_owner_id or user.id,
        budget=body.budget,
        scope=body.scope,
        project_type=body.project_type,
        tentative_start_date=body.tentative_start_date,
        handover_date=body.handover_date,
        promotion_date=datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        financial_year=body.financial_year,
        description=body.description,
        latest_remark=body.latest_remark,
        source=body.source,
        tags_json=json.dumps(body.tags),
        project_value=body.project_value,
        estimated_expenses=body.estimated_expenses,
        city=body.city,
        state=body.state,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    dispatch_webhooks(db, "project.created", {"id": p.id, "projectName": p.project_name, "stage": p.stage})
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _project_dict(p, users_map)


class ProjectPatch(BaseModel):
    stage: Optional[str] = None
    progress: Optional[float] = None
    latest_remark: Optional[str] = None
    is_delayed: Optional[bool] = None
    project_value: Optional[float] = None


@router.patch("/projects/{pid}")
def update_project(pid: int, body: ProjectPatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = db.get(Project, pid)
    if not p:
        raise HTTPException(status_code=404, detail="Project not found")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(p, k, v)
    db.commit()
    db.refresh(p)
    users_map = {u.id: u.name for u in db.query(User).all()}
    return _project_dict(p, users_map)


@router.delete("/projects/{pid}")
def delete_project(pid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = db.get(Project, pid)
    if p:
        db.delete(p)
        db.commit()
    return {"ok": True}


@router.get("/getAllLeadsAndProjects")
@router.get("/leadsAndProjects")
@router.post("/leads-projects-metadata")
def leads_and_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {
        "leads": [{"id": l.id, "name": f"{l.client_name} ({l.project_name or 'Lead'})"} for l in db.query(Lead).all()],
        "projects": [{"id": p.id, "name": p.project_name} for p in db.query(Project).all()],
    }


@router.get("/fetchAliasForAccount")
def fetch_alias(user: User = Depends(get_current_user)):
    return {"alias": "MMI"}


@router.get("/project-dashboard/insights/summary")
@router.get("/project-dashboard/insights")
@router.get("/project-dashboard/timeline")
def project_insights(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    projects = db.query(Project).all()
    delivered = sum(1 for p in projects if p.stage in {"Delivered", "Settled and Closed"})
    delayed = sum(1 for p in projects if p.is_delayed)
    active = len(projects) - delivered
    on_track = max(0, active - delayed)
    by_stage = Counter(p.stage for p in projects)
    by_city = Counter(p.city for p in projects)
    return {
        "kpis": {
            "activeProjects": active,
            "onTrack": on_track,
            "runningLate": delayed,
            "delivered": delivered,
            "totalValue": sum(p.project_value for p in projects),
        },
        "byStage": [{"stage": k, "count": v} for k, v in by_stage.items()],
        "byLocation": [{"city": k, "count": v} for k, v in by_city.items()],
        "timeline": [
            {"id": p.id, "projectName": p.project_name, "stage": p.stage, "progress": p.progress, "startDate": p.tentative_start_date, "handoverDate": p.handover_date, "isDelayed": p.is_delayed}
            for p in projects
        ],
    }


# --- Call Logs ---
@router.get("/call-logs")
def list_call_logs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [
        {
            "id": c.id, "leadId": c.lead_id, "userId": c.user_id, "userName": users_map.get(c.user_id or 0, ""),
            "contactName": c.contact_name, "phone": c.phone, "direction": c.direction, "durationSec": c.duration_sec,
            "status": c.status, "notes": c.notes, "calledAt": c.called_at.isoformat(),
        }
        for c in db.query(CallLog).order_by(CallLog.id.desc()).all()
    ]


class CallLogCreate(BaseModel):
    lead_id: Optional[int] = None
    contact_name: str
    phone: str
    direction: str = "Outbound"
    duration_sec: int = 120
    status: str = "Completed"
    notes: str = ""


@router.post("/call-logs")
def create_call_log(body: CallLogCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = CallLog(user_id=user.id, **body.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


# --- Vendors ---
@router.post("/fetchAllVendorsDynamic")
@router.post("/fetchFilteredVendors")
def list_vendors(isDeleted: bool = False, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Vendor).filter_by(is_deleted=isDeleted).order_by(Vendor.id.desc()).all()
    return [
        {
            "id": v.id,
            "businessName": v.business_name,
            "phone": v.phone,
            "countryCode": v.country_code,
            "email": v.email,
            "contactPerson": v.contact_person,
            "status": v.status,
            "categories": json.loads(v.categories_json or "[]"),
            "workingModel": v.working_model,
            "gst": v.gst,
            "pan": v.pan,
            "aadhar": v.aadhar,
            "description": v.description,
            "city": v.city,
            "state": v.state,
            "country": v.country,
            "locations": json.loads(v.locations_json or "[]"),
            "bankDetails": json.loads(v.bank_details_json or "{}"),
            "tdsSlab": v.tds_slab,
        }
        for v in rows
    ]


class VendorCreate(BaseModel):
    business_name: str
    phone: str
    country_code: str = "+91"
    email: str = ""
    contact_person: str = ""
    status: str = "Active"
    categories: list[str] = []
    working_model: str = "Labour + Material only"
    gst: str = ""
    aadhar: str = ""
    pan: str = ""
    description: str = ""
    city: str = "Pune"
    state: str = "Maharashtra"
    country: str = "India"
    locations: list[dict[str, str]] = []
    bank_details: dict[str, str] = {}
    tds_slab: str = "194C - 2%"


@router.post("/vendors")
def create_vendor(body: VendorCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    v = Vendor(
        business_name=body.business_name,
        phone=body.phone,
        country_code=body.country_code,
        email=body.email,
        contact_person=body.contact_person,
        status=body.status,
        categories_json=json.dumps(body.categories),
        working_model=body.working_model,
        gst=body.gst,
        aadhar=body.aadhar,
        pan=body.pan,
        description=body.description,
        city=body.city,
        state=body.state,
        country=body.country,
        locations_json=json.dumps(body.locations),
        bank_details_json=json.dumps(body.bank_details),
        tds_slab=body.tds_slab,
    )
    db.add(v)
    db.commit()
    db.refresh(v)
    return {"id": v.id}


@router.delete("/vendors/{vid}")
def delete_vendor(vid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    v = db.get(Vendor, vid)
    if v:
        v.is_deleted = True
        db.commit()
    return {"ok": True}


@router.get("/getVendorLocations")
def get_vendor_locations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Vendor).filter_by(is_deleted=False).all()
    return {
        "countries": sorted({v.country for v in rows if v.country}),
        "states": sorted({v.state for v in rows if v.state}),
        "cities": sorted({v.city for v in rows if v.city}),
    }


@router.get("/staticConfig")
def get_static_config(type: str = Query(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(ConfigOption).filter(ConfigOption.config_type == type).order_by(ConfigOption.sort_order).all()
    return [{"id": r.id, "name": r.name} for r in rows]


@router.get("/vendor/categories")
def get_vendor_categories(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(ConfigOption).filter(ConfigOption.config_type == "VENDOR_CATEGORY").order_by(ConfigOption.sort_order).all()
    return [{"id": r.id, "name": r.name} for r in rows]


# --- Inspirations ---
@router.get("/inspirations/design-styles/custom")
@router.get("/inspirations/design-styles/global")
def get_design_styles(user: User = Depends(get_current_user)):
    return ["Traditional Indian", "Minimilastic", "Luxury Glam", "Contemporary", "Rustic", "Eclectic", "Other", "Unlisted"]


@router.get("/inspirations/custom")
@router.get("/inspirations")
def list_inspirations(scope: Optional[str] = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = db.query(Inspiration)
    if scope:
        q = q.filter(Inspiration.scope == scope)
    return [
        {"id": i.id, "scope": i.scope, "title": i.title, "style": i.style, "roomType": i.room_type, "imageUrl": i.image_url, "tags": json.loads(i.tags_json or "[]")}
        for i in q.order_by(Inspiration.id.desc()).all()
    ]


@router.post("/inspirations")
async def create_inspiration(
    title: str = Form(...),
    style: str = Form("Contemporary"),
    room_type: str = Form("Living Room"),
    scope: str = Form("Custom"),
    image_url: str = Form(""),
    file: Optional[UploadFile] = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    final_url = image_url
    if file is not None and file.filename:
        final_url, _ = await save_upload(file, "inspirations")
    if not final_url:
        raise HTTPException(status_code=400, detail="Provide an image upload or URL")
    row = Inspiration(scope=scope, title=title, style=style, room_type=room_type, image_url=final_url, uploaded_by_id=user.id)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "imageUrl": row.image_url}


@router.delete("/inspirations/{iid}")
def delete_inspiration(iid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(Inspiration, iid)
    if row:
        db.delete(row)
        db.commit()
    return {"ok": True}


# --- Reports ---
@router.get("/reports/{report_type}")
def generate_report(report_type: str, format: str = "json", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users_map = {u.id: u.name for u in db.query(User).all()}
    if report_type == "payment":
        headers = ["Project", "Type", "Party", "Amount", "TDS", "Status", "Date"]
        rows = [[t.project_id, t.tx_type, t.party_name, t.amount, t.tds_amount, t.status, t.tx_date] for t in db.query(ProjectPayment).all()]
    elif report_type == "client":
        headers = ["Project", "Client", "Phone", "Stage", "Project Value", "Handover Date"]
        rows = [[p.project_name, p.client_name, p.phone, p.stage, p.project_value, p.handover_date] for p in db.query(Project).all()]
    elif report_type == "lead":
        headers = ["ID", "Client Name", "Phone", "Status", "Source", "Budget", "Value", "Assigned To"]
        rows = [[l.id, l.client_name, l.phone, l.status, l.source, l.budget, l.lead_value, users_map.get(l.assigned_to_id or 0, "")] for l in db.query(Lead).all()]
    elif report_type == "user":
        headers = ["ID", "Name", "Email", "Role", "Active", "Last Active"]
        rows = [[u.id, u.name, u.email, u.role_name, u.is_active, str(u.last_active_at or "")] for u in db.query(User).all()]
    else:  # manpower
        headers = ["User", "Work Date", "Check In", "Location", "Check Out", "Status"]
        rows = [[users_map.get(a.user_id, ""), a.work_date, a.check_in_time, a.check_in_location, a.check_out_time, a.status] for a in db.query(AttendanceRecord).all()]

    if format == "xlsx":
        data = export_xlsx_bytes(report_type, headers, rows)
        return Response(content=data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": f'attachment; filename="hzylo-{report_type}-report.xlsx"'})
    return {"headers": headers, "rows": rows}
