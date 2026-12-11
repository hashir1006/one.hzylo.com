from __future__ import annotations

import json
from collections import Counter
from datetime import datetime, timedelta, timezone
import re
from typing import Any, Optional

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user, hash_password
from ..db import get_db
from ..models import (
    AttendanceRecord,
    CallLog,
    ConfigOption,
    DriveItem,
    FollowUp,
    Inspiration,
    Lead,
    LeadActivity,
    Organization,
    Project,
    ProjectPayment,
    Quotation,
    Role,
    Task,
    TaskActivity,
    User,
    UserGroup,
    Vendor,
)
from ..permissions import (
    PERMISSION_CATALOG,
    get_user_permissions,
    has_perm,
    mask_phone,
    require_perm,
)
from ..services import dispatch_webhooks, export_xlsx_bytes, parse_tabular_upload, save_upload, send_email
from .aicoreapi_router import _quotation_dict

router = APIRouter(prefix="/crmapi", tags=["crmapi"])


def _activity_meta(dt: Optional[datetime]) -> tuple[str, str]:
    if not dt:
        return ("Never", "")
    dt_utc = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    days = (datetime.now(timezone.utc).date() - dt_utc.date()).days
    time_str = dt_utc.strftime("%I:%M %p").lstrip("0")
    if days <= 0:
        return ("Today", time_str)
    if days == 1:
        return ("1 day ago", time_str)
    return (f"{days} days ago", time_str)


def _followups_meta_map(db: Session) -> dict[int, dict[str, Any]]:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    rows = (
        db.query(FollowUp)
        .filter(FollowUp.lead_id.isnot(None), FollowUp.status == "Pending")
        .order_by(FollowUp.scheduled_date.asc(), FollowUp.scheduled_time.asc(), FollowUp.id.asc())
        .all()
    )
    out: dict[int, dict[str, Any]] = {}
    for f in rows:
        if not f.lead_id:
            continue
        bucket = out.setdefault(
            f.lead_id,
            {"next": None, "pendingCount": 0, "overdueCount": 0, "summary": []},
        )
        resched_count = len(json.loads(f.reschedule_history_json or "[]"))
        if bucket["next"] is None:
            bucket["next"] = {
                "id": f.id,
                "type": f.followup_type,
                "title": f.title,
                "scheduledDate": f.scheduled_date,
                "scheduledTime": f.scheduled_time,
                "priority": f.priority,
                "status": f.status,
            }
        bucket["pendingCount"] += 1
        if (f.scheduled_date or "")[:10] < today:
            bucket["overdueCount"] += 1
        bucket["summary"].append(
            {
                "id": f.id,
                "title": f.title,
                "type": f.followup_type,
                "scheduledDate": f.scheduled_date,
                "scheduledTime": f.scheduled_time,
                "status": f.status,
                "rescheduleCount": resched_count,
                "reminderMinutes": f.reminder_minutes,
            }
        )
    return out


def _mask_alt_contacts(raw_json: str, mask: bool) -> list[dict[str, Any]]:
    items = json.loads(raw_json or "[]")
    if not mask:
        return items
    return [{**c, "phone": mask_phone(c.get("phone", ""))} if isinstance(c, dict) else c for c in items]


def _lead_dict(
    l: Lead,
    users_map: dict[int, str],
    mask_lead_phone: bool = False,
    followups_meta: Optional[dict[int, dict[str, Any]]] = None,
) -> dict[str, Any]:
    fmeta = (followups_meta or {}).get(l.id, {})
    return {
        "id": l.id,
        "clientName": l.client_name,
        "phone": mask_phone(l.phone) if mask_lead_phone else l.phone,
        "countryCode": l.country_code,
        "email": l.email,
        "role": l.role,
        "alternateContacts": _mask_alt_contacts(l.alternate_contacts_json, mask_lead_phone),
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
        "nextFollowUp": fmeta.get("next"),
        "pendingFollowUpsCount": fmeta.get("pendingCount", 0),
        "overdueFollowUpsCount": fmeta.get("overdueCount", 0),
        "followUpsSummary": fmeta.get("summary", []),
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


@router.get("/permissionCatalog")
def get_permission_catalog(user: User = Depends(get_current_user)):
    return PERMISSION_CATALOG


def _role_dict(r: Role, user_counts: dict[str, int]) -> dict[str, Any]:
    return {
        "id": r.id,
        "name": r.name,
        "description": r.description,
        "isGlobal": bool(r.is_global),
        "userCount": user_counts.get(r.name, 0),
        "permissions": json.loads(r.permissions_json or "[]"),
    }


@router.get("/getAllRoles")
def get_all_roles(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user_counts = Counter(u.role_name for u in db.query(User).all())
    return [_role_dict(r, user_counts) for r in db.query(Role).all()]


@router.get("/roles/{role_id}")
def get_role(role_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.get(Role, role_id)
    if not r:
        raise HTTPException(status_code=404, detail="Role not found")
    user_counts = {r.name: db.query(User).filter(User.role_name == r.name).count()}
    return _role_dict(r, user_counts)


class RoleCreate(BaseModel):
    name: str
    description: str = ""
    permissions: list[str] = []


class RolePatch(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    permissions: Optional[list[str]] = None


@router.post("/roles")
def create_role(
    body: RoleCreate,
    user: User = Depends(require_perm("users.role_management")),
    db: Session = Depends(get_db),
):
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Role name is required")
    if db.query(Role).filter(Role.name == name).first():
        raise HTTPException(status_code=400, detail="Role with this name already exists")
    r = Role(name=name, description=body.description, is_global=False, permissions_json=json.dumps(body.permissions))
    db.add(r)
    db.commit()
    db.refresh(r)
    return _role_dict(r, {r.name: 0})


@router.patch("/roles/{role_id}")
def update_role(
    role_id: int,
    body: RolePatch,
    user: User = Depends(require_perm("users.role_management")),
    db: Session = Depends(get_db),
):
    r = db.get(Role, role_id)
    if not r:
        raise HTTPException(status_code=404, detail="Role not found")
    if r.is_global:
        raise HTTPException(status_code=403, detail="Global roles cannot be modified")
    if body.name is not None:
        new_name = body.name.strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="Role name cannot be empty")
        dup = db.query(Role).filter(Role.name == new_name, Role.id != role_id).first()
        if dup:
            raise HTTPException(status_code=400, detail="Role with this name already exists")
        old_name = r.name
        r.name = new_name
        if old_name != new_name:
            db.query(User).filter(User.role_name == old_name).update({"role_name": new_name})
    if body.description is not None:
        r.description = body.description
    if body.permissions is not None:
        r.permissions_json = json.dumps(body.permissions)
    db.commit()
    db.refresh(r)
    cnt = db.query(User).filter(User.role_name == r.name).count()
    return _role_dict(r, {r.name: cnt})


@router.delete("/roles/{role_id}")
def delete_role(
    role_id: int,
    user: User = Depends(require_perm("users.role_management")),
    db: Session = Depends(get_db),
):
    r = db.get(Role, role_id)
    if not r:
        raise HTTPException(status_code=404, detail="Role not found")
    if r.is_global:
        raise HTTPException(status_code=403, detail="Global roles cannot be deleted")
    if db.query(User).filter(User.role_name == r.name).count() > 0:
        raise HTTPException(status_code=400, detail="Cannot delete role with assigned users")
    db.delete(r)
    db.commit()
    return {"ok": True}


@router.get("/groups")
def list_groups(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [{"id": g.id, "name": g.name, "memberIds": json.loads(g.member_ids_json or "[]")} for g in db.query(UserGroup).all()]


class GroupCreate(BaseModel):
    name: str
    member_ids: list[int] = []


class GroupPatch(BaseModel):
    name: Optional[str] = None
    member_ids: Optional[list[int]] = None


@router.post("/groups")
def create_group(body: GroupCreate, user: User = Depends(require_perm("users.add_edit")), db: Session = Depends(get_db)):
    g = UserGroup(name=body.name.strip(), member_ids_json=json.dumps(body.member_ids))
    db.add(g)
    db.commit()
    db.refresh(g)
    return {"id": g.id, "name": g.name, "memberIds": body.member_ids}


@router.patch("/groups/{gid}")
def update_group(gid: int, body: GroupPatch, user: User = Depends(require_perm("users.add_edit")), db: Session = Depends(get_db)):
    g = db.get(UserGroup, gid)
    if not g:
        raise HTTPException(status_code=404, detail="Group not found")
    if body.name is not None:
        g.name = body.name.strip()
    if body.member_ids is not None:
        g.member_ids_json = json.dumps(body.member_ids)
    db.commit()
    db.refresh(g)
    return {"id": g.id, "name": g.name, "memberIds": json.loads(g.member_ids_json or "[]")}


@router.delete("/groups/{gid}")
def delete_group(gid: int, user: User = Depends(require_perm("users.add_edit")), db: Session = Depends(get_db)):
    g = db.get(UserGroup, gid)
    if not g:
        raise HTTPException(status_code=404, detail="Group not found")
    db.delete(g)
    db.commit()
    return {"ok": True}


@router.get("/isUserActive")
def is_user_active(user: User = Depends(get_current_user)):
    return {"active": user.is_active}


def _user_row_dict(u: User, umap: dict[int, str], global_roles: set[str]) -> dict[str, Any]:
    act_label, act_time = _activity_meta(u.last_active_at)
    return {
        "id": u.id,
        "name": u.name,
        "email": u.email,
        "phone": u.phone,
        "dob": u.dob,
        "roleName": u.role_name,
        "isGlobalRole": u.role_name in global_roles,
        "managerId": u.manager_id,
        "managerName": umap.get(u.manager_id or 0, "—"),
        "isActive": u.is_active,
        "lastActiveAt": u.last_active_at.isoformat() if u.last_active_at else None,
        "activityLabel": act_label,
        "activityTime": act_time,
    }


@router.get("/getAllUsers")
@router.get("/allUsersForAccount")
def list_users(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users = db.query(User).all()
    umap = {u.id: u.name for u in users}
    global_roles = {r.name for r in db.query(Role).filter(Role.is_global == True).all()}  # noqa: E712
    return [_user_row_dict(u, umap, global_roles) for u in users]


@router.get("/getActiveUsers")
def list_active_users(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    all_users = db.query(User).all()
    umap = {u.id: u.name for u in all_users}
    global_roles = {r.name for r in db.query(Role).filter(Role.is_global == True).all()}  # noqa: E712
    return [_user_row_dict(u, umap, global_roles) for u in all_users if u.is_active]


class UserCreate(BaseModel):
    name: str
    email: str
    phone: str = ""
    dob: str = ""
    role_name: str = "Sales Executive"
    manager_id: Optional[int] = 1
    password: str = "hzylo123"


class UserPatch(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    dob: Optional[str] = None
    role_name: Optional[str] = None
    manager_id: Optional[int] = None
    is_active: Optional[bool] = None


class ResetPasswordBody(BaseModel):
    new_password: str = "hzylo123"


@router.post("/users")
def create_user(body: UserCreate, user: User = Depends(require_perm("users.add_edit")), db: Session = Depends(get_db)):
    if db.query(User).filter_by(email=body.email.strip()).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    org = db.query(Organization).first()
    active_cnt = db.query(User).filter_by(is_active=True).count()
    if org and active_cnt >= org.purchased_licenses:
        raise HTTPException(status_code=400, detail="License limit reached. Purchase more licenses or deactivate a user.")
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
    db.commit()
    db.refresh(u)
    return {"id": u.id, "name": u.name}


@router.patch("/users/{uid}")
def update_user(uid: int, body: UserPatch, user: User = Depends(require_perm("users.add_edit")), db: Session = Depends(get_db)):
    target = db.get(User, uid)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    data = body.model_dump(exclude_unset=True)
    if "is_active" in data:
        if target.id == user.id and data["is_active"] is False:
            raise HTTPException(status_code=400, detail="Cannot deactivate your own account")
        if data["is_active"] is True and not target.is_active:
            org = db.query(Organization).first()
            active_cnt = db.query(User).filter_by(is_active=True).count()
            if org and active_cnt >= org.purchased_licenses:
                raise HTTPException(status_code=400, detail="License limit reached. Purchase more licenses or deactivate a user.")
    for k, v in data.items():
        setattr(target, k, v)
    db.commit()
    db.refresh(target)
    all_users = db.query(User).all()
    umap = {u.id: u.name for u in all_users}
    global_roles = {r.name for r in db.query(Role).filter(Role.is_global == True).all()}  # noqa: E712
    return _user_row_dict(target, umap, global_roles)


@router.post("/users/{uid}/reset-password")
def reset_user_password(
    uid: int,
    body: ResetPasswordBody = ResetPasswordBody(),
    user: User = Depends(require_perm("users.add_edit")),
    db: Session = Depends(get_db),
):
    target = db.get(User, uid)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if len(body.new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    target.password_hash = hash_password(body.new_password)
    db.commit()
    return {"ok": True}


@router.patch("/users/{uid}/toggle")
def toggle_user(uid: int, user: User = Depends(require_perm("users.add_edit")), db: Session = Depends(get_db)):
    target = db.get(User, uid)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == user.id and target.is_active:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own account")
    if not target.is_active:
        org = db.query(Organization).first()
        active_cnt = db.query(User).filter_by(is_active=True).count()
        if org and active_cnt >= org.purchased_licenses:
            raise HTTPException(status_code=400, detail="License limit reached. Purchase more licenses or deactivate a user.")
    target.is_active = not target.is_active
    db.commit()
    return {"isActive": target.is_active}


@router.post("/users/buy-licenses")
def buy_licenses(count: int = 5, user: User = Depends(require_perm("users.add_edit")), db: Session = Depends(get_db)):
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
        "permissions": get_user_permissions(db, user),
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
class LeadFilterBody(BaseModel):
    statusIn: Optional[list[str]] = None
    assignedToIds: Optional[list[int]] = None
    salesOwnerIds: Optional[list[int]] = None
    sources: Optional[list[str]] = None
    projectTypes: Optional[list[str]] = None
    scopes: Optional[list[str]] = None
    budgets: Optional[list[str]] = None
    financialYears: Optional[list[str]] = None
    rating: Optional[int] = None
    isProspect: Optional[bool] = None
    dateField: Optional[str] = None
    dateFrom: Optional[str] = None
    dateTo: Optional[str] = None
    search: Optional[str] = None


def _lead_date_str(l: Lead, field: Optional[str]) -> str:
    if field == "updated_at":
        return l.updated_at.strftime("%Y-%m-%d") if l.updated_at else ""
    if field == "tentative_start_date":
        return (l.tentative_start_date or "")[:10]
    return l.created_at.strftime("%Y-%m-%d") if l.created_at else ""


def _apply_lead_filters(leads: list[Lead], body: Optional[LeadFilterBody]) -> list[Lead]:
    if not body:
        return leads
    out = leads
    if body.statusIn:
        allowed = set(body.statusIn)
        out = [l for l in out if l.status in allowed]
    if body.assignedToIds:
        allowed = set(body.assignedToIds)
        out = [l for l in out if l.assigned_to_id in allowed]
    if body.salesOwnerIds:
        allowed = set(body.salesOwnerIds)
        out = [l for l in out if l.sales_owner_id in allowed]
    if body.sources:
        allowed = set(body.sources)
        out = [l for l in out if l.source in allowed]
    if body.projectTypes:
        allowed = set(body.projectTypes)
        out = [l for l in out if l.project_type in allowed]
    if body.scopes:
        allowed = set(body.scopes)
        out = [l for l in out if l.scope in allowed]
    if body.budgets:
        allowed = set(body.budgets)
        out = [l for l in out if l.budget in allowed]
    if body.financialYears:
        allowed = set(body.financialYears)
        out = [l for l in out if l.financial_year in allowed]
    if body.rating is not None:
        out = [l for l in out if (l.rating or 0) >= body.rating]
    if body.isProspect is not None:
        out = [l for l in out if bool(l.is_prospect) == body.isProspect]
    if body.dateFrom or body.dateTo:
        dfrom = (body.dateFrom or "")[:10]
        dto = (body.dateTo or "")[:10]
        filtered_dates = []
        for l in out:
            d = _lead_date_str(l, body.dateField)
            if not d:
                continue
            if dfrom and d < dfrom:
                continue
            if dto and d > dto:
                continue
            filtered_dates.append(l)
        out = filtered_dates
    if body.search and body.search.strip():
        q = body.search.strip().lower()
        out = [
            l for l in out
            if q in (l.client_name or "").lower()
            or q in (l.phone or "").lower()
            or q in (l.email or "").lower()
            or q in (l.project_name or "").lower()
            or q in (l.city or "").lower()
            or q in (l.source or "").lower()
            or q in (l.latest_remark or "").lower()
        ]
    return out


def _log_lead_activity(db: Session, lead_id: int, user: User, activity_type: str, content: str) -> LeadActivity:
    row = LeadActivity(
        lead_id=lead_id,
        user_id=user.id,
        user_name=user.name,
        activity_type=activity_type,
        content=content,
    )
    db.add(row)
    return row


def _norm_phone_tail(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 10 else digits


def _find_lead_duplicates(db: Session, lead: Lead) -> list[Lead]:
    tail = _norm_phone_tail(lead.phone)
    email = (lead.email or "").strip().lower()
    others = db.query(Lead).filter(Lead.id != lead.id).order_by(Lead.id.desc()).all()
    dups = []
    for o in others:
        o_tail = _norm_phone_tail(o.phone)
        o_email = (o.email or "").strip().lower()
        if (tail and o_tail and o_tail == tail) or (email and o_email and o_email == email):
            dups.append(o)
    return dups


def _scoped_leads_query(db: Session, user: User, perms: list[str]):
    q = db.query(Lead)
    if not has_perm(perms, "sales.leads.all"):
        reportee_ids = [u.id for u in db.query(User).filter(User.manager_id == user.id).all()]
        allowed_ids = {user.id, *reportee_ids}
        q = q.filter((Lead.assigned_to_id.in_(allowed_ids)) | (Lead.sales_owner_id.in_(allowed_ids)))
    return q


@router.post("/allLeads")
def post_all_leads(
    body: Optional[LeadFilterBody] = Body(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    perms = get_user_permissions(db, user)
    mask = has_perm(perms, "sales.leads.phone_masking")
    users_map = {u.id: u.name for u in db.query(User).all()}
    fups_meta = _followups_meta_map(db)
    leads = _apply_lead_filters(_scoped_leads_query(db, user, perms).order_by(Lead.id.desc()).all(), body)
    return [_lead_dict(l, users_map, mask_lead_phone=mask, followups_meta=fups_meta) for l in leads]


@router.get("/allLeads")
def get_all_leads(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return post_all_leads(body=None, user=user, db=db)


@router.post("/myLeads")
def get_my_leads(
    body: Optional[LeadFilterBody] = Body(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    perms = get_user_permissions(db, user)
    mask = has_perm(perms, "sales.leads.phone_masking")
    users_map = {u.id: u.name for u in db.query(User).all()}
    fups_meta = _followups_meta_map(db)
    leads = (
        db.query(Lead)
        .filter((Lead.assigned_to_id == user.id) | (Lead.sales_owner_id == user.id))
        .order_by(Lead.id.desc())
        .all()
    )
    leads = _apply_lead_filters(leads, body)
    return [_lead_dict(l, users_map, mask_lead_phone=mask, followups_meta=fups_meta) for l in leads]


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
def create_lead(body: LeadCreate, user: User = Depends(require_perm("sales.leads.add_edit")), db: Session = Depends(get_db)):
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
    db.flush()
    _log_lead_activity(db, l.id, user, "note", l.latest_remark or f"Lead created ({l.status})")
    db.commit()
    db.refresh(l)
    dispatch_webhooks(db, "lead.created", {"id": l.id, "clientName": l.client_name, "status": l.status})
    users_map = {u.id: u.name for u in db.query(User).all()}
    mask = has_perm(get_user_permissions(db, user), "sales.leads.phone_masking")
    return _lead_dict(l, users_map, mask_lead_phone=mask, followups_meta=_followups_meta_map(db))


class LeadPatch(BaseModel):
    client_name: Optional[str] = None
    phone: Optional[str] = None
    country_code: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None
    alternate_contacts: Optional[list[dict[str, str]]] = None
    allow_multiple_phone: Optional[bool] = None
    project_name: Optional[str] = None
    sales_owner_id: Optional[int] = None
    assigned_to_id: Optional[int] = None
    status: Optional[str] = None
    budget: Optional[str] = None
    scope: Optional[str] = None
    project_type: Optional[str] = None
    tentative_start_date: Optional[str] = None
    financial_year: Optional[str] = None
    description: Optional[str] = None
    latest_remark: Optional[str] = None
    source: Optional[str] = None
    meta_details: Optional[str] = None
    tags: Optional[list[str]] = None
    tax_ids: Optional[list[str]] = None
    rating: Optional[int] = None
    is_prospect: Optional[bool] = None
    client_portal_enabled: Optional[bool] = None
    lead_value: Optional[float] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None


def _ensure_project_from_lead(db: Session, l: Lead, user: User, stage: str = "Planning", project_name: Optional[str] = None, project_owner_id: Optional[int] = None, project_value: Optional[float] = None) -> tuple[Project, bool]:
    existing = db.query(Project).filter_by(lead_id=l.id).first()
    if existing:
        return existing, False
    proj = Project(
        lead_id=l.id,
        client_name=l.client_name,
        phone=l.phone,
        email=l.email,
        role=l.role,
        project_name=project_name or l.project_name or f"{l.client_name} Interior",
        stage=stage,
        project_owner_id=project_owner_id or l.assigned_to_id or user.id,
        assigned_to_ids_json=json.dumps([project_owner_id or l.assigned_to_id or user.id]),
        sales_owner_id=l.sales_owner_id or user.id,
        budget=l.budget,
        scope=l.scope,
        project_type=l.project_type,
        tentative_start_date=l.tentative_start_date,
        promotion_date=datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        financial_year=l.financial_year,
        description=l.description,
        source=l.source,
        tags_json=l.tags_json,
        project_value=project_value if project_value is not None else l.lead_value,
        city=l.city,
        state=l.state,
        latest_remark="Converted from Lead",
    )
    db.add(proj)
    db.flush()
    return proj, True


@router.patch("/leads/{lid}")
def update_lead(lid: int, body: LeadPatch, user: User = Depends(require_perm("sales.leads.add_edit")), db: Session = Depends(get_db)):
    l = db.get(Lead, lid)
    if not l:
        raise HTTPException(status_code=404, detail="Lead not found")
    perms = get_user_permissions(db, user)
    if body.status == "Converted" and not has_perm(perms, "sales.leads.promote"):
        raise HTTPException(status_code=403, detail="Missing permission: sales.leads.promote")

    users_map = {u.id: u.name for u in db.query(User).all()}
    old_status = l.status
    old_assignee = l.assigned_to_id
    data = body.model_dump(exclude_unset=True)
    if "alternate_contacts" in data and data["alternate_contacts"] is not None:
        l.alternate_contacts_json = json.dumps(data.pop("alternate_contacts"))
    else:
        data.pop("alternate_contacts", None)
    if "tags" in data and data["tags"] is not None:
        l.tags_json = json.dumps(data.pop("tags"))
    else:
        data.pop("tags", None)
    if "tax_ids" in data and data["tax_ids"] is not None:
        l.tax_ids_json = json.dumps(data.pop("tax_ids"))
    else:
        data.pop("tax_ids", None)

    changed_keys = []
    for k, v in data.items():
        if v is not None:
            if getattr(l, k) != v:
                changed_keys.append(k)
            setattr(l, k, v)

    logged = False
    if "status" in changed_keys and l.status != old_status:
        _log_lead_activity(db, l.id, user, "status", f"Status changed from {old_status} to {l.status}")
        logged = True
    if body.latest_remark is not None and body.latest_remark.strip() and "latest_remark" in changed_keys:
        _log_lead_activity(db, l.id, user, "remark", body.latest_remark.strip())
        logged = True
    if "assigned_to_id" in changed_keys and l.assigned_to_id != old_assignee:
        _log_lead_activity(db, l.id, user, "note", f"Assigned lead to {users_map.get(l.assigned_to_id or 0, 'Unassigned')}")
        logged = True
    if changed_keys and not logged:
        _log_lead_activity(db, l.id, user, "note", f"Updated lead details ({', '.join(changed_keys)})")

    if body.status == "Converted":
        proj, created_proj = _ensure_project_from_lead(db, l, user)
        if created_proj:
            _log_lead_activity(db, l.id, user, "promotion", f"Promoted lead to Project: {proj.project_name}")

    db.commit()
    db.refresh(l)
    dispatch_webhooks(db, "lead.updated", {"id": l.id, "status": l.status})
    mask = has_perm(perms, "sales.leads.phone_masking")
    return _lead_dict(l, users_map, mask_lead_phone=mask, followups_meta=_followups_meta_map(db))


@router.delete("/leads/{lid}")
def delete_lead(lid: int, user: User = Depends(require_perm("sales.leads.delete")), db: Session = Depends(get_db)):
    l = db.get(Lead, lid)
    if l:
        db.delete(l)
        db.commit()
    return {"ok": True}


@router.get("/leads/export")
def export_leads(user: User = Depends(require_perm("sales.leads.export")), db: Session = Depends(get_db)):
    perms = get_user_permissions(db, user)
    mask = has_perm(perms, "sales.leads.phone_masking")
    users_map = {u.id: u.name for u in db.query(User).all()}
    rows = [
        [l.id, l.client_name, mask_phone(l.phone) if mask else l.phone, l.email, l.project_name, l.status, l.source, l.budget, l.lead_value, users_map.get(l.assigned_to_id or 0, ""), l.latest_remark]
        for l in _scoped_leads_query(db, user, perms).order_by(Lead.id.desc()).all()
    ]
    data = export_xlsx_bytes("Leads", ["ID", "Client Name", "Phone", "Email", "Project Name", "Status", "Source", "Budget", "Lead Value", "Assigned To", "Latest Remark"], rows)
    return Response(content=data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": 'attachment; filename="hzylo-leads.xlsx"'})


@router.get("/leads/template")
def lead_import_template():
    headers = [
        "Name", "Phone", "Email", "Description", "Project Name", "Remarks",
        "Tags", "Address", "Status", "Scope", "Rating", "Follow Up Date", "Project Type",
    ]
    rows = [
        [
            "Aarav Mehta", "+919876543210;+918765432109", "aarav@example.com",
            "Residential renovation lead", "Mehta Residence", "Imported from template",
            "Renovation;Premium", "Bangalore, India", "Created", "3BHK Full Renovation",
            4, "10-08-2026", "Residential",
        ],
        [
            "Ananya Sharma", "+918765432109", "ananya@example.com",
            "Interior design lead", "Sharma Apartment", "Imported from template",
            "Interior;Apartment", "Pune, India", "In Progress", "Interior Only",
            3, "20-08-2026", "Commercial",
        ],
        [],
        ["Remove these sample rows and fill your data."],
        ["Do not remove header row. Two columns 'Name' and 'Phone' are mandatory. Rest is optional."],
        ["Phone numbers must include country code. Multiple numbers can be separated with ';'."],
        ["Rating must be an integer between 1 and 5."],
        ["Follow Up Date must be in DD-MM-YYYY format."],
        ["Any unrecognized column or header will be ignored during bulk upload."],
    ]
    data = export_xlsx_bytes("data", headers, rows)
    return Response(content=data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", headers={"Content-Disposition": 'attachment; filename="lead_bulk_import_template.xlsx"'})


@router.post("/leads/import")
async def import_leads_bulk(file: UploadFile = File(...), user: User = Depends(require_perm("sales.leads.add_edit")), db: Session = Depends(get_db)):
    content = await file.read()
    rows = parse_tabular_upload(file.filename or "leads.csv", content)
    created = 0
    for r in rows:
        cname = r.get("client_name") or r.get("client name") or r.get("name")
        raw_phone = r.get("phone") or r.get("client_number")
        if not cname or not raw_phone:
            continue
        phones = [p.strip() for p in raw_phone.split(";") if p.strip()]
        if not phones:
            continue
        tags = [t.strip() for t in (r.get("tags") or "").split(";") if t.strip()]
        addr_parts = [a.strip() for a in (r.get("address") or r.get("city") or "").split(",") if a.strip()]
        city = addr_parts[0] if addr_parts else "Pune"
        country = addr_parts[-1] if len(addr_parts) > 1 else "India"
        try:
            rating = max(0, min(5, int(float(r.get("rating") or 0))))
        except ValueError:
            rating = 0
        lead = Lead(
            client_name=cname,
            phone=phones[0],
            alternate_contacts_json=json.dumps([{"phone": p} for p in phones[1:]]),
            allow_multiple_phone=len(phones) > 1,
            email=r.get("email", ""),
            description=r.get("description") or "",
            project_name=r.get("project_name") or r.get("project name") or "",
            latest_remark=r.get("remarks") or r.get("latest_remark") or "",
            tags_json=json.dumps(tags),
            city=city,
            country=country,
            status=r.get("status") or "Created",
            scope=r.get("scope") or "",
            rating=rating,
            project_type=r.get("project_type") or r.get("project type") or "Residential",
            source=r.get("source") or "Website",
            budget=r.get("budget") or "",
            assigned_to_id=user.id,
            sales_owner_id=user.id,
        )
        db.add(lead)
        db.flush()
        fdate = (r.get("follow up date") or r.get("follow_up_date") or "").strip()
        if fdate:
            iso_date = ""
            for fmt in ("%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y"):
                try:
                    iso_date = datetime.strptime(fdate[:10], fmt).strftime("%Y-%m-%d")
                    break
                except ValueError:
                    continue
            if iso_date:
                db.add(FollowUp(
                    lead_id=lead.id,
                    followup_type="Callback",
                    assignee_id=user.id,
                    title=f"Follow-up: {lead.client_name}",
                    scheduled_date=iso_date,
                    scheduled_time="11:00",
                    priority="Medium",
                    status="Pending",
                ))
        created += 1
    db.commit()
    return {"imported": created}


def _check_lead_access(db: Session, l: Lead, user: User, perms: list[str]) -> None:
    if has_perm(perms, "sales.leads.all"):
        return
    reportee_ids = [u.id for u in db.query(User).filter(User.manager_id == user.id).all()]
    allowed_ids = {user.id, *reportee_ids}
    if l.assigned_to_id not in allowed_ids and l.sales_owner_id not in allowed_ids:
        raise HTTPException(status_code=403, detail="Not authorized to view this lead")


def _activity_dict(a: LeadActivity) -> dict[str, Any]:
    return {
        "id": a.id,
        "leadId": a.lead_id,
        "userId": a.user_id,
        "userName": a.user_name,
        "activityType": a.activity_type,
        "content": a.content,
        "createdAt": a.created_at.isoformat() if a.created_at else "",
    }


@router.get("/leads/{lid}")
def get_lead_workspace(lid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    l = db.get(Lead, lid)
    if not l:
        raise HTTPException(status_code=404, detail="Lead not found")
    perms = get_user_permissions(db, user)
    _check_lead_access(db, l, user, perms)
    mask = has_perm(perms, "sales.leads.phone_masking")
    users_map = {u.id: u.name for u in db.query(User).all()}
    fups_meta = _followups_meta_map(db)

    activities = db.query(LeadActivity).filter_by(lead_id=lid).order_by(LeadActivity.id.desc()).all()
    follow_ups = db.query(FollowUp).filter_by(lead_id=lid).order_by(FollowUp.scheduled_date.desc(), FollowUp.id.desc()).all()
    call_logs = db.query(CallLog).filter_by(lead_id=lid).order_by(CallLog.id.desc()).all()
    tasks = db.query(Task).filter_by(project_or_lead_type="Lead", project_or_lead_id=lid).order_by(Task.id.desc()).all()
    quotations = db.query(Quotation).filter_by(source_type="Leads", source_id=lid).order_by(Quotation.id.desc()).all()
    documents = (
        db.query(DriveItem)
        .filter((DriveItem.lead_id == lid) | (DriveItem.scope == f"Lead:{lid}"))
        .order_by(DriveItem.id.desc())
        .all()
    )
    duplicates = _find_lead_duplicates(db, l)
    proj = db.query(Project).filter_by(lead_id=lid).first()

    return {
        "lead": _lead_dict(l, users_map, mask_lead_phone=mask, followups_meta=fups_meta),
        "project": _project_dict(proj, users_map) if proj else None,
        "activities": [_activity_dict(a) for a in activities],
        "followUps": [
            {
                "id": f.id,
                "leadId": f.lead_id,
                "projectId": f.project_id,
                "type": f.followup_type,
                "assigneeId": f.assignee_id,
                "assigneeName": users_map.get(f.assignee_id or 0, ""),
                "title": f.title,
                "meetLink": f.meet_link,
                "durationMinutes": f.duration_minutes,
                "scheduledDate": f.scheduled_date,
                "scheduledTime": f.scheduled_time,
                "priority": f.priority,
                "status": f.status,
                "reminderMinutes": f.reminder_minutes,
                "notes": f.notes,
                "rescheduleHistory": (rh := json.loads(f.reschedule_history_json or "[]")),
                "rescheduleCount": len(rh),
                "comments": json.loads(f.comments_json or "[]"),
                "attachments": json.loads(f.attachments_json or "[]"),
                "completionNote": f.completion_note or "",
            }
            for f in follow_ups
        ],
        "callLogs": [
            {
                "id": c.id,
                "leadId": c.lead_id,
                "userId": c.user_id,
                "userName": users_map.get(c.user_id or 0, ""),
                "contactName": c.contact_name,
                "phone": mask_phone(c.phone) if mask else c.phone,
                "direction": c.direction,
                "durationSec": c.duration_sec,
                "status": c.status,
                "notes": c.notes,
                "calledAt": c.called_at.isoformat() if c.called_at else "",
            }
            for c in call_logs
        ],
        "tasks": [
            {
                "id": t.id,
                "code": t.code,
                "title": t.title,
                "assigneeId": t.assignee_id,
                "assigneeName": users_map.get(t.assignee_id or 0, "Unassigned"),
                "reviewerId": t.reviewer_id,
                "status": t.status,
                "reviewStatus": t.review_status,
                "priority": t.priority,
                "dueDate": t.due_date,
                "dueTime": t.due_time,
                "description": t.description,
            }
            for t in tasks
        ],
        "quotations": [_quotation_dict(q, users_map) for q in quotations],
        "documents": [
            {
                "id": d.id,
                "scope": d.scope,
                "name": d.name,
                "description": d.description,
                "fileUrl": d.file_url,
                "sizeBytes": d.size_bytes,
                "tags": json.loads(d.tags_json or "[]"),
                "uploadedBy": d.uploaded_by_name,
                "uploadedAt": d.uploaded_at.strftime("%Y-%m-%d") if d.uploaded_at else "",
            }
            for d in documents
        ],
        "duplicates": [_lead_dict(d, users_map, mask_lead_phone=mask) for d in duplicates],
    }


class LeadNoteCreate(BaseModel):
    content: str
    mentioned_user_ids: list[int] = []
    create_task: bool = False
    task_title: Optional[str] = None
    task_due_date: Optional[str] = None
    task_priority: str = "Medium"


@router.post("/leads/{lid}/notes")
def add_lead_note(lid: int, body: LeadNoteCreate, user: User = Depends(require_perm("sales.leads.add_edit")), db: Session = Depends(get_db)):
    l = db.get(Lead, lid)
    if not l:
        raise HTTPException(status_code=404, detail="Lead not found")
    act = _log_lead_activity(db, lid, user, "note", body.content.strip())
    created_task = None
    if body.create_task or body.mentioned_user_ids:
        num = (db.query(Task).order_by(Task.id.desc()).first().id if db.query(Task).first() else 0) + 65
        while db.query(Task).filter_by(code=f"MMI-{num}").first():
            num += 1
        assignee_id = body.mentioned_user_ids[0] if body.mentioned_user_ids else (l.assigned_to_id or user.id)
        task = Task(
            code=f"MMI-{num}",
            title=body.task_title or f"Follow up on {l.client_name}: {body.content.strip()[:80]}",
            assignee_id=assignee_id,
            reviewer_id=user.id,
            status="Created",
            review_status="Pending",
            priority=body.task_priority,
            due_date=body.task_due_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            project_or_lead_type="Lead",
            project_or_lead_id=l.id,
            project_or_lead_name=f"{l.client_name} ({l.project_name or 'Lead'})",
            description=body.content.strip(),
            created_by_id=user.id,
        )
        db.add(task)
        db.flush()
        db.add(TaskActivity(task_id=task.id, user_id=user.id, user_name=user.name, action="created", comment=f"Created from Lead #{l.id} note"))
        created_task = task
    db.commit()
    db.refresh(act)
    res: dict[str, Any] = {"activity": _activity_dict(act)}
    if created_task:
        db.refresh(created_task)
        res["createdTask"] = {"id": created_task.id, "code": created_task.code, "title": created_task.title, "assigneeId": created_task.assignee_id}
    return res


class LeadPromoteBody(BaseModel):
    project_name: Optional[str] = None
    stage: str = "Planning"
    project_owner_id: Optional[int] = None
    project_value: Optional[float] = None


@router.post("/leads/{lid}/promote")
def promote_lead(
    lid: int,
    body: Optional[LeadPromoteBody] = Body(default=None),
    user: User = Depends(require_perm("sales.leads.promote")),
    db: Session = Depends(get_db),
):
    l = db.get(Lead, lid)
    if not l:
        raise HTTPException(status_code=404, detail="Lead not found")
    b = body or LeadPromoteBody()
    old_status = l.status
    l.status = "Converted"
    proj, created_proj = _ensure_project_from_lead(
        db, l, user,
        stage=b.stage,
        project_name=b.project_name,
        project_owner_id=b.project_owner_id,
        project_value=b.project_value,
    )
    if old_status != "Converted":
        _log_lead_activity(db, l.id, user, "status", f"Status changed from {old_status} to Converted")
    if created_proj:
        _log_lead_activity(db, l.id, user, "promotion", f"Promoted lead to Project: {proj.project_name}")
    db.commit()
    db.refresh(l)
    db.refresh(proj)
    dispatch_webhooks(db, "lead.promoted", {"leadId": l.id, "projectId": proj.id, "projectName": proj.project_name})
    users_map = {u.id: u.name for u in db.query(User).all()}
    mask = has_perm(get_user_permissions(db, user), "sales.leads.phone_masking")
    return {
        "lead": _lead_dict(l, users_map, mask_lead_phone=mask, followups_meta=_followups_meta_map(db)),
        "project": _project_dict(proj, users_map),
    }


@router.get("/leads/{lid}/duplicates")
def get_lead_duplicates(lid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    l = db.get(Lead, lid)
    if not l:
        raise HTTPException(status_code=404, detail="Lead not found")
    perms = get_user_permissions(db, user)
    _check_lead_access(db, l, user, perms)
    mask = has_perm(perms, "sales.leads.phone_masking")
    users_map = {u.id: u.name for u in db.query(User).all()}
    return [_lead_dict(d, users_map, mask_lead_phone=mask) for d in _find_lead_duplicates(db, l)]


@router.post("/leads/{lid}/welcome")
def send_lead_welcome(lid: int, user: User = Depends(require_perm("sales.leads.add_edit")), db: Session = Depends(get_db)):
    l = db.get(Lead, lid)
    if not l:
        raise HTTPException(status_code=404, detail="Lead not found")
    if l.email:
        send_email(
            db,
            l.email,
            f"Welcome to Make My Interiors — {l.project_name or l.client_name}",
            f"Hi {l.client_name},\n\nThank you for connecting with Make My Interiors! Our design & sales team is excited to discuss your project.\n\nWarm regards,\n{user.name}",
        )
    act = _log_lead_activity(db, lid, user, "welcome", f"Sent welcome message to {l.client_name}")
    db.commit()
    db.refresh(act)
    return {"ok": True, "activity": _activity_dict(act)}


class LeadAuditFilterBody(BaseModel):
    range: str = "30d"  # 7d | 30d | 90d | all | custom
    dateField: str = "created_at"  # created_at | updated_at | tentative_start_date
    dateFrom: Optional[str] = None
    dateTo: Optional[str] = None
    userId: Optional[int] = None


@router.post("/lead-audit-dashboard")
def lead_insights(
    body: Optional[LeadAuditFilterBody] = Body(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    b = body or LeadAuditFilterBody()
    perms = get_user_permissions(db, user)
    can_team = has_perm(perms, "sales.insights.view") or has_perm(perms, "sales.leads.all")
    if not can_team and b.userId is not None and b.userId != user.id:
        raise HTTPException(status_code=403, detail="Missing permission: sales.insights.view")

    now = datetime.now(timezone.utc)
    today_str = now.strftime("%Y-%m-%d")
    dfrom = (b.dateFrom or "")[:10]
    dto = (b.dateTo or "")[:10]
    if not dfrom and b.range in {"7d", "30d", "90d"}:
        days = int(b.range[:-1])
        dfrom = (now - timedelta(days=days)).strftime("%Y-%m-%d")
        if not dto and b.dateField != "tentative_start_date":
            dto = today_str

    all_leads = db.query(Lead).all()
    if not can_team:
        reportee_ids = [u.id for u in db.query(User).filter(User.manager_id == user.id).all()]
        allowed_ids = {user.id, *reportee_ids}
        all_leads = [l for l in all_leads if l.assigned_to_id in allowed_ids or l.sales_owner_id in allowed_ids]
    elif b.userId:
        all_leads = [l for l in all_leads if l.assigned_to_id == b.userId or l.sales_owner_id == b.userId]

    leads: list[Lead] = []
    for l in all_leads:
        d = _lead_date_str(l, b.dateField)
        if (dfrom or dto) and not d:
            continue
        if dfrom and d < dfrom:
            continue
        if dto and d > dto:
            continue
        leads.append(l)

    total = len(leads)
    converted = sum(1 for l in leads if l.status == "Converted")
    lost = sum(1 for l in leads if l.status == "Lost")
    junk = sum(1 for l in leads if l.status == "Junk")
    unassigned = sum(1 for l in leads if not l.assigned_to_id)
    total_value = sum(float(l.lead_value or 0.0) for l in leads)

    by_source = Counter(l.source or "Other" for l in leads)
    source_val: dict[str, float] = {}
    for l in leads:
        src = l.source or "Other"
        source_val[src] = source_val.get(src, 0.0) + float(l.lead_value or 0.0)

    by_city = Counter(l.city or "Unknown" for l in leads)
    by_state = Counter(l.state or "Unknown" for l in leads)
    by_status = Counter(l.status for l in leads)
    val_by_status: dict[str, float] = {}
    for l in leads:
        val_by_status[l.status] = val_by_status.get(l.status, 0.0) + float(l.lead_value or 0.0)

    # Real daily / weekly / monthly trends
    daily_counts: dict[str, dict[str, Any]] = {}
    weekly_counts: dict[str, dict[str, Any]] = {}
    monthly_counts: dict[str, dict[str, Any]] = {}
    for l in leads:
        d = _lead_date_str(l, b.dateField) or today_str
        val = float(l.lead_value or 0.0)
        if d not in daily_counts:
            daily_counts[d] = {"label": d, "count": 0, "value": 0.0}
        daily_counts[d]["count"] += 1
        daily_counts[d]["value"] += val

        dt_obj = datetime.strptime(d[:10], "%Y-%m-%d")
        iso_year, iso_week, _ = dt_obj.isocalendar()
        wkey = f"{iso_year}-W{iso_week:02d}"
        if wkey not in weekly_counts:
            weekly_counts[wkey] = {"label": wkey, "count": 0, "value": 0.0}
        weekly_counts[wkey]["count"] += 1
        weekly_counts[wkey]["value"] += val

        mkey = d[:7]
        if mkey not in monthly_counts:
            monthly_counts[mkey] = {"label": mkey, "count": 0, "value": 0.0}
        monthly_counts[mkey]["count"] += 1
        monthly_counts[mkey]["value"] += val

    # Ordered funnel stages by LEAD_STATUS sort_order
    status_order = {
        opt.name: opt.sort_order
        for opt in db.query(ConfigOption).filter(ConfigOption.config_type == "LEAD_STATUS").all()
    }
    funnel_stages = [
        {"stage": st, "count": cnt, "value": val_by_status.get(st, 0.0)}
        for st, cnt in sorted(by_status.items(), key=lambda item: (status_order.get(item[0], 999), -item[1]))
    ]

    # Team breakdown
    users = db.query(User).filter_by(is_active=True).all()
    team_rows = []
    for u in users:
        u_leads = [l for l in leads if l.assigned_to_id == u.id or l.sales_owner_id == u.id]
        if not u_leads and "Sales" not in u.role_name and u.id not in {1, 3}:
            continue
        u_total = len(u_leads)
        u_conv = sum(1 for l in u_leads if l.status == "Converted")
        u_hot = sum(1 for l in u_leads if l.status == "Hot")
        u_lost = sum(1 for l in u_leads if l.status in {"Lost", "Junk"})
        u_val = sum(float(l.lead_value or 0.0) for l in u_leads)
        team_rows.append({
            "userId": u.id,
            "userName": u.name,
            "roleName": u.role_name,
            "total": u_total,
            "converted": u_conv,
            "hot": u_hot,
            "lost": u_lost,
            "value": u_val,
            "conversionRate": round((u_conv / u_total) * 100, 1) if u_total else 0.0,
        })
    team_rows.sort(key=lambda r: (-r["converted"], -r["total"], -r["value"]))

    qualified_statuses = {"Qualifying", "Hot", "Requirement Gathered", "Visit Planned", "Meeting Done", "Estimate Shared", "In Negotiation", "Pending on Client Decision", "Converted"}
    meeting_statuses = {"Visit Planned", "Meeting Done", "Estimate Shared", "In Negotiation", "Pending on Client Decision", "Converted"}
    estimate_statuses = {"Estimate Shared", "In Negotiation", "Pending on Client Decision", "Converted"}
    conversion_track = [
        {"stage": "Received", "count": total, "rate": 100.0 if total else 0.0},
        {"stage": "Qualified", "count": sum(1 for l in leads if l.status in qualified_statuses), "rate": round(sum(1 for l in leads if l.status in qualified_statuses) / total * 100, 1) if total else 0.0},
        {"stage": "Meeting / Visit", "count": sum(1 for l in leads if l.status in meeting_statuses), "rate": round(sum(1 for l in leads if l.status in meeting_statuses) / total * 100, 1) if total else 0.0},
        {"stage": "Estimate Shared", "count": sum(1 for l in leads if l.status in estimate_statuses), "rate": round(sum(1 for l in leads if l.status in estimate_statuses) / total * 100, 1) if total else 0.0},
        {"stage": "Converted", "count": converted, "rate": round(converted / total * 100, 1) if total else 0.0},
    ]

    return {
        "conversionAnalysis": {
            "unassignedLeads": unassigned,
            "received": total,
            "converted": converted,
            "lost": lost,
            "junk": junk,
            "activePipeline": max(0, total - converted - lost - junk),
            "totalValue": total_value,
            "conversionRate": round((converted / total) * 100, 1) if total else 0.0,
        },
        "dailyTrends": [daily_counts[k] for k in sorted(daily_counts.keys())],
        "weeklyTrends": [weekly_counts[k] for k in sorted(weekly_counts.keys())],
        "monthlyTrends": [monthly_counts[k] for k in sorted(monthly_counts.keys())],
        "sourceOverview": [{"source": k, "count": v, "value": source_val.get(k, 0.0)} for k, v in by_source.most_common()],
        "locationDistribution": {
            "byState": [{"state": k, "count": v} for k, v in by_state.most_common()],
            "byCity": [{"city": k, "count": v} for k, v in by_city.most_common()],
        },
        "funnelStages": funnel_stages,
        "teamBreakdown": team_rows,
        "conversionTrack": conversion_track,
    }


# --- Projects & Insights ---
@router.post("/allProjects")
@router.get("/allProjects")
def get_all_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    perms = get_user_permissions(db, user)
    users_map = {u.id: u.name for u in db.query(User).all()}
    projects = db.query(Project).order_by(Project.id.desc()).all()
    if not has_perm(perms, "execution.projects.all"):
        projects = [
            p for p in projects
            if p.project_owner_id == user.id
            or p.sales_owner_id == user.id
            or user.id in json.loads(p.assigned_to_ids_json or "[]")
        ]
    return [_project_dict(p, users_map) for p in projects]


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
def create_project(body: ProjectCreate, user: User = Depends(require_perm("execution.projects.add_edit")), db: Session = Depends(get_db)):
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
def update_project(pid: int, body: ProjectPatch, user: User = Depends(require_perm("execution.projects.add_edit")), db: Session = Depends(get_db)):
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
def delete_project(pid: int, user: User = Depends(require_perm("execution.projects.delete")), db: Session = Depends(get_db)):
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
def list_call_logs(
    lead_id: Optional[int] = None,
    user_id: Optional[int] = None,
    from_: Optional[str] = Query(None, alias="from"),
    to: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    perms = get_user_permissions(db, user)
    mask = has_perm(perms, "sales.leads.phone_masking")
    users_map = {u.id: u.name for u in db.query(User).all()}
    q = db.query(CallLog)
    if lead_id is not None:
        q = q.filter(CallLog.lead_id == lead_id)
    if user_id is not None:
        q = q.filter(CallLog.user_id == user_id)
    rows = q.order_by(CallLog.id.desc()).all()
    if from_ or to:
        dfrom = (from_ or "")[:10]
        dto = (to or "")[:10]
        filtered = []
        for c in rows:
            d = c.called_at.strftime("%Y-%m-%d") if c.called_at else ""
            if dfrom and d < dfrom:
                continue
            if dto and d > dto:
                continue
            filtered.append(c)
        rows = filtered
    return [
        {
            "id": c.id, "leadId": c.lead_id, "userId": c.user_id, "userName": users_map.get(c.user_id or 0, ""),
            "contactName": c.contact_name, "phone": mask_phone(c.phone) if mask else c.phone,
            "direction": c.direction, "durationSec": c.duration_sec,
            "status": c.status, "notes": c.notes, "calledAt": c.called_at.isoformat() if c.called_at else "",
        }
        for c in rows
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
    if row.lead_id:
        _log_lead_activity(
            db,
            row.lead_id,
            user,
            "call",
            f"{row.direction} call ({row.status}, {row.duration_sec}s): {row.notes or 'Logged call'}",
        )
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
        perms = get_user_permissions(db, user)
        mask = has_perm(perms, "sales.leads.phone_masking")
        headers = ["ID", "Client Name", "Phone", "Status", "Source", "Budget", "Value", "Assigned To"]
        rows = [
            [l.id, l.client_name, mask_phone(l.phone) if mask else l.phone, l.status, l.source, l.budget, l.lead_value, users_map.get(l.assigned_to_id or 0, "")]
            for l in _scoped_leads_query(db, user, perms).all()
        ]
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
